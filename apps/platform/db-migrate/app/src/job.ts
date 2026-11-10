import { join } from 'node:path';
import type { Writable } from 'node:stream';
import { createLogger, withRequestContext, type Logger } from 'platform-shared-logging';
import { DatabaseQueryError } from 'platform-shared-postgres';
import { parseJobArgs, type JobArgs } from './args.ts';
import {
  APP_ID,
  migratorUrl,
  newTraceId,
  readAppVersion,
  runBootstrap,
  runMigrate,
  TENANT_LOGINS,
} from './commands.ts';
import { readConfig, type Env, type JobConfig } from './config.ts';
import { secretsInit } from './secrets.ts';

/** Where a run reads its version and migrations, and where it writes; `main.ts` passes the process's own. */
export interface JobIo {
  /** The build output folder: package.json (the version) and migrations/<domain> sit beside main.js. */
  readonly folder: string;
  readonly stdout: Writable;
  readonly stderr: Writable;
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
  if (args.command === 'bootstrap' || args.command === 'install') {
    print(await runBootstrap({ adminUrl: needed(config.adminUrl, 'ADMIN_DATABASE_URL'), tenant, secretsDir }));
  }
  if (args.command === 'migrate' || args.command === 'install') {
    const url =
      args.command === 'install'
        ? migratorUrl(needed(config.adminUrl, 'ADMIN_DATABASE_URL'), tenant)
        : needed(config.migratorUrl, 'MIGRATOR_DATABASE_URL');
    const appVersion = await readAppVersion(io.folder);
    logger.info('migrating', { tenant, appVersion });
    const applied = await runMigrate({ migratorUrl: url, tenant, secretsDir, migrationsDir: join(io.folder, 'migrations'), appVersion, traceId });
    for (const file of applied) print(file);
    if (applied.length === 0) print('nothing to apply');
  }
}

/** One run of the job; returns its exit code. Its own module, so tests run it in-process with their own streams. */
export async function runJob(argv: readonly string[], env: Env, io: JobIo): Promise<number> {
  const printError = (line: string) => io.stderr.write(`${line}\n`);
  let args: JobArgs;
  try {
    args = parseJobArgs(argv);
  } catch (error) {
    printError(errorMessage(error));
    return 1;
  }
  const result = readConfig(args.command, env);
  if (!result.ok) {
    // Nothing runs until every setting the command uses is valid
    for (const error of result.errors) printError(error);
    return 1;
  }
  const logger = createLogger({ name: APP_ID, level: result.config.logLevel, stream: io.stderr });
  const traceId = newTraceId();
  // Every line this run logs carries its trace id, set before the first one (critique R6-C15)
  return withRequestContext(traceId, async () => {
    logger.info('run', { command: args.command, traceId });
    try {
      await runCommand(args, result.config, traceId, logger, io);
      return 0;
    } catch (error) {
      // Library errors redact URLs and never hold a password (FR-009); the database's code says why without values
      const code = error instanceof DatabaseQueryError ? error.code : undefined;
      logger.error('failed', { command: args.command, error: errorMessage(error), ...(code !== undefined && { code }) });
      return 1;
    }
  });
}
