import { join } from 'node:path';
import type { Writable } from 'node:stream';
import { createLogger, withRequestContext, type Logger } from 'platform-shared-logging';
import { DatabaseQueryError } from 'platform-shared-postgres';
import { startTracing, type Tracing } from 'platform-shared-telemetry';
import { inSpan } from 'platform-shared-tracing';
import { parseJobArgs, type JobArgs } from './args.ts';
import { APP_ID, droppedMessage, migratorUrl, readAppVersion, runBootstrap, runDrop, runMigrate, TENANT_LOGINS } from './commands.ts';
import { readConfig, type Env, type JobConfig } from './config.ts';
import { secretsInit } from './secrets.ts';
import { runReset, runSeed } from './seed.ts';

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

/** Command output goes to stdout, one line each; log lines go to stderr. */
async function runCommand(args: JobArgs, config: JobConfig, traceId: string, logger: Logger, io: JobIo): Promise<void> {
  const print = (line: string) => io.stdout.write(`${line}\n`);
  const { secretsDir } = config;
  if (args.command === 'secrets-init') {
    const written = await secretsInit(secretsDir, args.tenant, TENANT_LOGINS);
    for (const file of written) print(`wrote ${file}`);
    if (written.length === 0) print('nothing to write');
    return;
  }
  const tenant = needed(config.tenant, 'TENANT');
  if (args.command === 'seed' || args.command === 'reset') {
    const input = { adminUrl: needed(config.adminUrl, 'ADMIN_DATABASE_URL'), tenant, secretsDir, traceId };
    print(await (args.command === 'seed' ? runSeed(input) : runReset(input)));
    return;
  }
  if (args.command === 'recreate') {
    const now = io.now?.() ?? new Date();
    const dropped = await runDrop({ adminUrl: needed(config.adminUrl, 'ADMIN_DATABASE_URL'), tenant, secretsDir, now });
    // The drop's own record: the database is gone, so no row can hold it (#254)
    logger.info('dropped', { tenant, ...dropped });
    print(droppedMessage(tenant, dropped));
  }
  // recreate goes on as install does
  const installs = args.command === 'install' || args.command === 'recreate';
  if (args.command === 'bootstrap' || installs) {
    print(await runBootstrap({ adminUrl: needed(config.adminUrl, 'ADMIN_DATABASE_URL'), tenant, secretsDir }));
  }
  if (args.command === 'migrate' || installs) {
    const url = installs
      ? migratorUrl(needed(config.adminUrl, 'ADMIN_DATABASE_URL'), tenant)
      : needed(config.migratorUrl, 'MIGRATOR_DATABASE_URL');
    const appVersion = await readAppVersion(io.folder);
    logger.info('migrating', { tenant, appVersion });
    const applied = await runMigrate({ migratorUrl: url, tenant, secretsDir, migrationsDir: join(io.folder, 'migrations'), appVersion, traceId });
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
  if (!result.ok) {
    // Nothing runs until every setting the command uses is valid
    for (const error of result.errors) printError(error);
    return { exitCode: 1 };
  }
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
          await runCommand(args, result.config, traceId, logger, io);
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
