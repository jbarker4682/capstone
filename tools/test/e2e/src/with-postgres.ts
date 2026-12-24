import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { ensureDockerRunning, withDeadline } from 'tools-test-common/docker';
import { errorMessage } from './fixtures.ts';

export const WITH_POSTGRES_USAGE =
  'usage: with-postgres [--url-env <NAME>] [--base-url-env <NAME>] [--admin-password-env <NAME>] [--secret-env <NAME>]... [--setup <command>]... [--seed <file.sql>] -- <command...>';

// The same image as the functional tests' container and the local Compose database (spec 010 research R8)
const IMAGE = 'postgres:17.11-alpine';
// Long enough for a first image pull
const START_DEADLINE_MS = 120_000;
const SEED_IN_CONTAINER = '/tmp/seed.sql';

export interface WithPostgresArgs {
  /** The variable that carries the container's admin URL to `--setup` and the command; default `DATABASE_URL`. */
  urlEnv: string;
  /**
   * When given, the variable that carries the container's URL with no username and no password, for commands that put
   * their own login in it, such as the migration job's routine commands (ADR 0098).
   */
  baseUrlEnv?: string;
  /**
   * When given, the variable that holds the admin password; the URL then leaves the password out, as the apps' URLs do
   * (spec 011 FR-059, ADR 0089).
   */
  adminPasswordEnv?: string;
  /**
   * Variables that each hold a new random secret: the login passwords and keys the setup steps and the command read
   * through the env secret source (ADR 0089), such as a signing key.
   */
  secretEnvs?: string[];
  /**
   * Run in order before the seed, e.g. a migration job's steps; each is split on spaces because it runs without a shell
   * (no quoting; set a variable with `env NAME=value <command>`). The first that fails ends the run with its code.
   */
  setup?: string[][];
  seed?: string;
  command: string[];
}

const ENV_NAME = /^[A-Z][A-Z0-9_]*$/;
// 32 random bytes, base64url: as long as a signing key needs (platform-shared-iam-data's minimum)
const SECRET_BYTES = 32;

function envName(option: string, value: string): string {
  if (!ENV_NAME.test(value)) {
    throw new Error(`with-postgres: ${option} must match ^[A-Z][A-Z0-9_]*$\n${WITH_POSTGRES_USAGE}`);
  }
  return value;
}

function optionalEnv(option: string, value: string | undefined): string | undefined {
  return value === undefined ? undefined : envName(option, value);
}

const present = (name: string | undefined): string[] => (name === undefined ? [] : [name]);

// Each variable is set once, so no value replaces another (a secret, the admin password or a URL)
function assertNamedOnce(names: readonly string[]): void {
  const twice = names.find((name, index) => names.indexOf(name) !== index);
  if (twice !== undefined) {throw new Error(`with-postgres: ${twice} is named twice\n${WITH_POSTGRES_USAGE}`);}
}

function setupCommand(line: string): string[] {
  const parts = line.split(/\s+/).filter((part) => part !== '');
  if (parts.length === 0) {throw new Error(`with-postgres: --setup needs a command\n${WITH_POSTGRES_USAGE}`);}
  return parts;
}

export function parseWithPostgresArgs(argv: readonly string[]): WithPostgresArgs {
  const separator = argv.indexOf('--');
  const command = separator < 0 ? [] : argv.slice(separator + 1);
  if (command.length === 0) {throw new Error(`with-postgres: a command after -- is required\n${WITH_POSTGRES_USAGE}`);}
  const { values } = (() => {
    try {
      return parseArgs({
        args: argv.slice(0, separator),
        options: {
          'url-env': { type: 'string' },
          'base-url-env': { type: 'string' },
          'admin-password-env': { type: 'string' },
          'secret-env': { type: 'string', multiple: true },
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
  const baseUrlEnv = optionalEnv('--base-url-env', values['base-url-env']);
  const adminPasswordEnv = optionalEnv('--admin-password-env', values['admin-password-env']);
  const secretEnvs = values['secret-env']?.map((name) => envName('--secret-env', name));
  assertNamedOnce([urlEnv, ...present(baseUrlEnv), ...present(adminPasswordEnv), ...(secretEnvs ?? [])]);
  return {
    urlEnv,
    command,
    ...(baseUrlEnv !== undefined && { baseUrlEnv }),
    ...(adminPasswordEnv !== undefined && { adminPasswordEnv }),
    ...(secretEnvs && { secretEnvs }),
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
    if (file === undefined) {return Promise.resolve(1);}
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
  if (result.exitCode !== 0) {throw new Error(`with-postgres: the seed file failed:\n${result.output}`);}
}

function withoutPassword(url: string): string {
  const parsed = new URL(url);
  parsed.password = '';
  return parsed.href;
}

function withoutLogin(url: string): string {
  const parsed = new URL(url);
  parsed.username = '';
  parsed.password = '';
  return parsed.href;
}

/**
 * The variables the setup steps and the command get: the URL (without its password when `adminPasswordEnv` is given,
 * which then holds it), the URL with no login in `baseUrlEnv` when given, a new random secret in each of `secretEnvs`,
 * and `SECRET_SOURCE=env` when any secret is handed over, so the apps read them through the env secret source. Nothing
 * is written to a file (ADR 0089).
 */
export function childEnv(args: Pick<WithPostgresArgs, 'urlEnv' | 'baseUrlEnv' | 'adminPasswordEnv' | 'secretEnvs'>, url: string, password: string): Record<string, string> {
  const { urlEnv, baseUrlEnv, adminPasswordEnv, secretEnvs = [] } = args;
  const base = baseUrlEnv === undefined ? {} : { [baseUrlEnv]: withoutLogin(url) };
  if (adminPasswordEnv === undefined && secretEnvs.length === 0) {return { [urlEnv]: url, ...base };}
  const secrets = Object.fromEntries(secretEnvs.map((name) => [name, randomBytes(SECRET_BYTES).toString('base64url')]));
  const admin = adminPasswordEnv === undefined ? { [urlEnv]: url } : { [urlEnv]: withoutPassword(url), [adminPasswordEnv]: password };
  return { SECRET_SOURCE: 'env', ...secrets, ...admin, ...base };
}

/** Starts a throwaway database, runs setup, seed, and the command against it, and removes it; returns the exit code. */
export async function runWithPostgres(args: WithPostgresArgs, cwd: string): Promise<number> {
  const seedFile = args.seed === undefined ? undefined : resolve(cwd, args.seed);
  if (seedFile !== undefined && !existsSync(seedFile)) {throw new Error(`with-postgres: seed file ${args.seed} not found`);}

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
      if (runner.interrupted) {break;}
      const code = await runner.run(setup);
      if (code !== 0) {return code;}
    }
    if (seedFile !== undefined && !runner.interrupted) {await seed(container, seedFile);}
    if (runner.interrupted) {return SIGNAL_EXIT[runner.interrupted];}
    return runner.run(args.command);
  };
  try {
    return await steps({ ...process.env, ...childEnv(args, container.getConnectionUri(), container.getPassword()) });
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
