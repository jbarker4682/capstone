import type { Writable } from 'node:stream';
import { createLogger, withRequestContext } from 'platform-shared-logging';
import { DatabaseQueryError } from 'platform-shared-postgres';
import { readSecretSource } from 'platform-shared-secrets';
import { startTracing, type Tracing } from 'platform-shared-telemetry';
import { inSpan } from 'platform-shared-tracing';
import type { Env } from 'runtime-agnostic-shared-config';
import { parseJobArgs, type JobArgs } from './args.ts';
import { APP_ID, readAppVersion } from './commands.ts';
import { readConfig } from './config.ts';
import { JOB_COMMANDS } from './job-commands.ts';
import { jobSecrets } from './login-secrets.ts';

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

/** How a run ended: its exit code, and its trace id once the run's root span has started. */
export interface JobResult {
  readonly exitCode: number;
  readonly traceId?: string;
}

/**
 * One run of the job: the command the registry names (`job-commands.ts`). Its own module, so tests and the Lambda
 * handler run it in-process with their own streams. Command output goes to stdout, one line each; log lines go to
 * stderr.
 */
export async function runJob(argv: readonly string[], env: Env, io: JobIo): Promise<JobResult> {
  const printError = (line: string) => io.stderr.write(`${line}\n`);
  let args: JobArgs;
  try {
    args = parseJobArgs(argv);
  } catch (error) {
    printError(errorMessage(error));
    return { exitCode: 1 };
  }
  const { command } = args;
  const result = readConfig(JOB_COMMANDS[command].uses, env);
  // The passwords are read through the source SECRET_SOURCE picks: the environment locally, Secrets Manager on AWS
  const secretSource = readSecretSource(env);
  if (!result.ok || 'errors' in secretSource) {
    // Nothing runs until every setting the command uses is valid, every error at once
    for (const error of [...(result.ok ? [] : result.errors), ...('errors' in secretSource ? secretSource.errors : [])]) {printError(error);}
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
  const print = (line: string) => io.stdout.write(`${line}\n`);
  try {
    // One trace per run: its root span's id is the run's trace id in every log line, row, and change row (spec 013
    // R1-C9, C4), set before the first line (critique R6-C15)
    return await inSpan(`db-migrate.${command}`, {}, (span) =>
      withRequestContext(span.traceId, async () => {
        logger.info('run', { command });
        const { traceId } = span;
        try {
          await args.run({ config: result.config, secrets, traceId, logger, folder: io.folder, print });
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
