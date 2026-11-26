import { join } from 'node:path';
import type { Writable } from 'node:stream';
import { createLogger, withRequestContext, type Logger } from 'platform-shared-logging';
import { DatabaseQueryError } from 'platform-shared-postgres';
import { readSecretSource } from 'platform-shared-secrets';
import { startTracing, type Tracing } from 'platform-shared-telemetry';
import { inSpan } from 'platform-shared-tracing';
import type { Env } from 'runtime-agnostic-shared-config';
import { parseJobArgs, type JobArgs } from './args.ts';
import { APP_ID, droppedMessage, migratorUrl, readAppVersion, runBootstrap, runDrop, runMigrate } from './commands.ts';
import { readConfig, type JobConfig } from './config.ts';
import { jobSecrets, type JobSecrets } from './login-secrets.ts';
import { runReset, runSeed, type SeedInput } from './seed.ts';

/** Where a run reads its version and migrations, and where it writes; `main.ts` passes the process's own. */
export interface JobIo {
  /** The build output folder: package.json (the version) and migrations/<domain> sit beside main.js. */
  readonly folder: string;
  readonly stdout: Writable;
  readonly stderr: Writable;
  /** The clock `recreate` checks go-live against; the real one when left out, so only tests set it. */
  readonly now?: () => Date;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

// readConfig has read every setting the command uses, so a missing one here is a programming error
function needed(value: string | undefined, name: string): string {
  if (value === undefined) throw new Error(`${name} was not read for this command`);
  return value;
}

/** What one command run reads: its settings, its passwords, its trace id and its logger. */
interface CommandRun {
  readonly config: JobConfig;
  readonly secrets: JobSecrets;
  readonly traceId: string;
  readonly logger: Logger;
}

// seed and reset print one line per persona; reset takes the persona the command line names, if any
function sampleLines(args: JobArgs, input: SeedInput): Promise<string[]> {
  return args.command === 'seed' ? runSeed(input) : runReset(input, args.persona);
}

/** Command output goes to stdout, one line each; log lines go to stderr. */
async function runCommand(args: JobArgs, { config, secrets, traceId, logger }: CommandRun, io: JobIo): Promise<void> {
  const print = (line: string) => io.stdout.write(`${line}\n`);
  const { tenant } = config;
  if (args.command === 'seed' || args.command === 'reset') {
    const input = { adminUrl: needed(config.adminUrl, 'ADMIN_DATABASE_URL'), tenant, secrets, traceId };
    for (const line of await sampleLines(args, input)) print(line);
    return;
  }
  if (args.command === 'recreate') {
    const now = io.now?.() ?? new Date();
    const dropped = await runDrop({ adminUrl: needed(config.adminUrl, 'ADMIN_DATABASE_URL'), tenant, secrets, now });
    // The drop's own record: the database is gone, so no row can hold it (#254)
    logger.info('dropped', { tenant, ...dropped });
    print(droppedMessage(tenant, dropped));
  }
  // recreate goes on as install does
  const installs = args.command === 'install' || args.command === 'recreate';
  if (args.command === 'bootstrap' || installs) {
    print(await runBootstrap({ adminUrl: needed(config.adminUrl, 'ADMIN_DATABASE_URL'), tenant, secrets }));
  }
  if (args.command === 'migrate' || installs) {
    const url = installs
      ? migratorUrl(needed(config.adminUrl, 'ADMIN_DATABASE_URL'), tenant)
      : needed(config.migratorUrl, 'MIGRATOR_DATABASE_URL');
    const appVersion = await readAppVersion(io.folder);
    logger.info('migrating', { tenant, appVersion });
    const applied = await runMigrate({ migratorUrl: url, secrets, migrationsDir: join(io.folder, 'migrations'), appVersion, traceId });
    for (const file of applied) print(file);
    if (applied.length === 0) print('nothing to apply');
  }
}

/** How a run ended: its exit code, and its trace id once the run's root span has started. */
export interface JobResult {
  readonly exitCode: number;
  readonly traceId?: string;
}

/** One run of the job. Its own module, so tests and the Lambda handler run it in-process with their own streams. */
export async function runJob(argv: readonly string[], env: Env, io: JobIo): Promise<JobResult> {
  const printError = (line: string) => io.stderr.write(`${line}\n`);
  let args: JobArgs;
  try {
    args = parseJobArgs(argv);
  } catch (error) {
    printError(errorMessage(error));
    return { exitCode: 1 };
  }
  const result = readConfig(args.command, env);
  // The passwords are read through the source SECRET_SOURCE picks: the environment locally, Secrets Manager on AWS
  const secretSource = readSecretSource(env);
  if (!result.ok || 'errors' in secretSource) {
    // Nothing runs until every setting the command uses is valid, every error at once
    for (const error of [...(result.ok ? [] : result.errors), ...('errors' in secretSource ? secretSource.errors : [])]) printError(error);
    return { exitCode: 1 };
  }
  const secrets = jobSecrets(secretSource.source, result.config.secretNames);
  const logger = createLogger({ name: APP_ID, level: result.config.logLevel, stream: io.stderr });
  let tracing: Tracing;
  try {
    // The version names the service in traces; a folder without one (a test's) leaves it out, and migrate still
    // refuses to run without it
    const serviceVersion = await readAppVersion(io.folder).catch(() => undefined);
    tracing = startTracing({ serviceName: APP_ID, ...(serviceVersion !== undefined && { serviceVersion }), env });
  } catch (error) {
    printError(errorMessage(error));
    return { exitCode: 1 };
  }
  const { command } = args;
  try {
    // One trace per run: its root span's id is the run's trace id in every log line, row, and change row (spec 013
    // R1-C9, C4), set before the first line (critique R6-C15)
    return await inSpan(`db-migrate.${command}`, {}, (span) =>
      withRequestContext(span.traceId, async () => {
        logger.info('run', { command });
        const { traceId } = span;
        try {
          await runCommand(args, { config: result.config, secrets, traceId, logger }, io);
          return { exitCode: 0, traceId };
        } catch (error) {
          // Library errors redact URLs and never hold a password (FR-009); the database's code says why without values
          const code = error instanceof DatabaseQueryError ? error.code : undefined;
          logger.error('failed', { command, error: errorMessage(error), ...(code !== undefined && { code }) });
          span.fail(code ?? (error instanceof Error ? error.name : 'unknown'));
          return { exitCode: 1, traceId };
        }
      }),
    );
  } finally {
    // Sends the run's spans before the process (or the Lambda invocation) ends
    await tracing.shutdown();
  }
}
