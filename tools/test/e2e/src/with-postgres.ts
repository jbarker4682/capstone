import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, normalize, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { ensureDockerRunning, withDeadline } from 'tools-test-common/docker';
import { errorMessage } from './fixtures.ts';

export const WITH_POSTGRES_USAGE =
  'usage: with-postgres [--url-env <NAME>] [--secrets-dir-env <NAME> [--secret <path>]...] [--setup <command>]... [--seed <file.sql>] -- <command...>';

// The same image as the functional tests' container and the local Compose database (spec 010 research R8)
const IMAGE = 'postgres:17.11-alpine';
// Long enough for a first image pull
const START_DEADLINE_MS = 120_000;
const SEED_IN_CONTAINER = '/tmp/seed.sql';

export interface WithPostgresArgs {
  /** The variable that carries the container's admin URL to `--setup` and the command; default `DATABASE_URL`. */
  urlEnv: string;
  /**
   * When given, the variable naming a temporary folder that holds the admin password in `admin`; the URL then
   * leaves the password out (spec 011 FR-059, ADR 0043).
   */
  secretsDirEnv?: string;
  /**
   * Files made in the secrets folder before the setup steps, as paths inside it, each holding a new random secret: the
   * secrets an app needs that no setup step writes, such as a signing key (spec 012 Phase 8).
   */
  secrets?: string[];
  /**
   * Run in order before the seed, e.g. a migration job's steps; each is split on spaces because it runs without a shell
   * (no quoting; set a variable with `env NAME=value <command>`). The first that fails ends the run with its code.
   */
  setup?: string[][];
  seed?: string;
  command: string[];
}

const ENV_NAME = /^[A-Z][A-Z0-9_]*$/;
// As the migration job's secrets-init writes a password: 32 random bytes, base64url
const SECRET_BYTES = 32;

function envName(option: string, value: string): string {
  if (!ENV_NAME.test(value)) {
    throw new Error(`with-postgres: ${option} must match ^[A-Z][A-Z0-9_]*$\n${WITH_POSTGRES_USAGE}`);
  }
  return value;
}

function setupCommand(line: string): string[] {
  const parts = line.split(/\s+/).filter((part) => part !== '');
  if (parts.length === 0) throw new Error(`with-postgres: --setup needs a command\n${WITH_POSTGRES_USAGE}`);
  return parts;
}

// A path inside the secrets folder: never absolute, never above it
function secretPath(path: string): string {
  const normal = normalize(path);
  if (isAbsolute(path) || normal === '.' || normal === '..' || normal.startsWith(`..${sep}`)) {
    throw new Error(`with-postgres: --secret ${path} must be a path inside the secrets folder\n${WITH_POSTGRES_USAGE}`);
  }
  return normal;
}

export function parseWithPostgresArgs(argv: readonly string[]): WithPostgresArgs {
  const separator = argv.indexOf('--');
  const command = separator < 0 ? [] : argv.slice(separator + 1);
  if (command.length === 0) throw new Error(`with-postgres: a command after -- is required\n${WITH_POSTGRES_USAGE}`);
  const { values } = (() => {
    try {
      return parseArgs({
        args: argv.slice(0, separator),
        options: {
          'url-env': { type: 'string' },
          'secrets-dir-env': { type: 'string' },
          secret: { type: 'string', multiple: true },
          setup: { type: 'string', multiple: true },
          seed: { type: 'string' },
        },
        strict: true,
        allowPositionals: false,
      });
    } catch (error) {
      throw new Error(`with-postgres: ${errorMessage(error)}\n${WITH_POSTGRES_USAGE}`, { cause: error });
    }
  })();
  const setup = values.setup?.map(setupCommand);
  const urlEnv = envName('--url-env', values['url-env'] ?? 'DATABASE_URL');
  const secretsDirEnv = values['secrets-dir-env'];
  const secrets = values.secret?.map(secretPath);
  if (secrets && secretsDirEnv === undefined) {
    throw new Error(`with-postgres: --secret needs --secrets-dir-env\n${WITH_POSTGRES_USAGE}`);
  }
  return {
    urlEnv,
    command,
    ...(secretsDirEnv !== undefined && { secretsDirEnv: envName('--secrets-dir-env', secretsDirEnv) }),
    ...(secrets && { secrets }),
    ...(setup && { setup }),
    ...(values.seed !== undefined && { seed: values.seed }),
  };
}

type Signal = 'SIGINT' | 'SIGTERM';

const SIGNALS: readonly Signal[] = ['SIGINT', 'SIGTERM'];

// 128 + signal number, as a shell reports a process ended by that signal
const SIGNAL_EXIT: Record<Signal, number> = { SIGINT: 130, SIGTERM: 143 };

class Runner {
  private readonly env: NodeJS.ProcessEnv;
  private child: ReturnType<typeof spawn> | undefined;
  interrupted: Signal | undefined;

  constructor(env: NodeJS.ProcessEnv) {
    this.env = env;
    for (const signal of SIGNALS) {
      process.on(signal, () => {
        this.interrupted = signal;
        this.child?.kill(signal);
      });
    }
  }

  /** Runs one command without a shell, stdio inherited; resolves with its exit code. */
  run([file, ...args]: string[]): Promise<number> {
    if (file === undefined) return Promise.resolve(1);
    return new Promise((done, fail) => {
      const child = spawn(file, args, { stdio: 'inherit', env: this.env });
      this.child = child;
      child.on('error', fail);
      child.on('exit', (code, signal) => {
        this.child = undefined;
        done(code ?? (signal === 'SIGINT' || signal === 'SIGTERM' ? SIGNAL_EXIT[signal] : 1));
      });
    });
  }
}

async function seed(container: StartedPostgreSqlContainer, file: string): Promise<void> {
  await container.copyFilesToContainer([{ source: file, target: SEED_IN_CONTAINER }]);
  const result = await container.exec([
    'psql',
    '-v',
    'ON_ERROR_STOP=1',
    '-U',
    container.getUsername(),
    '-d',
    container.getDatabase(),
    '-f',
    SEED_IN_CONTAINER,
  ]);
  if (result.exitCode !== 0) throw new Error(`with-postgres: the seed file failed:\n${result.output}`);
}

/**
 * Runs `work` with a new temporary folder holding `password` in `admin` and a new random secret in each of `secrets`
 * (paths inside the folder), each mode 0600 in folders mode 0700, and removes the folder however `work` ends.
 */
export async function withSecretsDir<T>(
  password: string,
  work: (dir: string) => Promise<T>,
  secrets: readonly string[] = [],
): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), 'with-postgres-secrets-'));
  try {
    await writeFile(join(dir, 'admin'), password, { mode: 0o600 });
    for (const path of secrets) {
      const file = join(dir, path);
      await mkdir(dirname(file), { recursive: true, mode: 0o700 });
      // wx: a secret named twice, or named admin, fails instead of replacing one already written
      await writeFile(file, randomBytes(SECRET_BYTES).toString('base64url'), { mode: 0o600, flag: 'wx' });
    }
    return await work(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function withoutPassword(url: string): string {
  const parsed = new URL(url);
  parsed.password = '';
  return parsed.href;
}

/** Starts a throwaway database, runs setup, seed, and the command against it, and removes it; returns the exit code. */
export async function runWithPostgres(args: WithPostgresArgs, cwd: string): Promise<number> {
  const seedFile = args.seed === undefined ? undefined : resolve(cwd, args.seed);
  if (seedFile !== undefined && !existsSync(seedFile)) throw new Error(`with-postgres: seed file ${args.seed} not found`);

  await ensureDockerRunning();
  const starting = new PostgreSqlContainer(IMAGE).start();
  const container = await withDeadline(
    starting,
    START_DEADLINE_MS,
    `with-postgres: PostgreSQL did not start within ${START_DEADLINE_MS / 1000} s`,
  );
  const steps = async (env: NodeJS.ProcessEnv): Promise<number> => {
    const runner = new Runner(env);
    for (const setup of args.setup ?? []) {
      if (runner.interrupted) break;
      const code = await runner.run(setup);
      if (code !== 0) return code;
    }
    if (seedFile !== undefined && !runner.interrupted) await seed(container, seedFile);
    if (runner.interrupted) return SIGNAL_EXIT[runner.interrupted];
    return runner.run(args.command);
  };
  const url = container.getConnectionUri();
  try {
    const { secretsDirEnv } = args;
    if (secretsDirEnv === undefined) return await steps({ ...process.env, [args.urlEnv]: url });
    // Every exit path (a failed setup or command, a signal, an error) leaves through withSecretsDir's finally
    return await withSecretsDir(
      container.getPassword(),
      (dir) => steps({ ...process.env, [args.urlEnv]: withoutPassword(url), [secretsDirEnv]: dir }),
      args.secrets,
    );
  } finally {
    await container.stop();
  }
}

export async function main(): Promise<void> {
  let code = 1;
  try {
    code = await runWithPostgres(parseWithPostgresArgs(process.argv.slice(2)), process.cwd());
  } catch (error) {
    console.error(errorMessage(error));
  }
  // Testcontainers keeps a connection to its reaper open, so the process would not end on its own
  process.exit(code);
}
