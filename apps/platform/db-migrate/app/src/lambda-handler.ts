import { dirname } from 'node:path';
import { Writable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { isTenantName, materializeSsmSecrets, TENANT_NAME_RULE } from 'platform-shared-postgres';
import type { Command, Env } from './config.ts';
import { runJob, type JobIo, type JobResult } from './job.ts';

/** The commands the Lambda runs; `secrets-init` stays local, since the passwords live in SSM (spec 013 AWS 1.3). */
export type LambdaCommand = Exclude<Command, 'secrets-init'>;

const COMMANDS: readonly LambdaCommand[] = ['bootstrap', 'migrate', 'install', 'seed', 'reset', 'recreate'];

/** The invoke payload (spec 013 contract AWS 3.2). */
export interface MigrateEvent {
  readonly command: LambdaCommand;
  readonly tenant: string;
}

/** What a successful run returns to `Invoke`: the job's stdout lines and the run's trace id. */
export interface MigrateResponse {
  readonly status: 'ok';
  readonly command: LambdaCommand;
  readonly tenant: string;
  readonly traceId: string | undefined;
  readonly output: string[];
}

/** What the handler calls; `handler` below passes the real ones, tests pass fakes. */
export interface HandlerDeps {
  /** Writes the SSM passwords to files and returns their folder (`materializeSsmSecrets`). */
  readonly materialize: () => Promise<string | undefined>;
  readonly run: (argv: readonly string[], env: Env, io: JobIo) => Promise<JobResult>;
  /** The build output folder: package.json and migrations/ sit beside lambda-handler.js. */
  readonly folder: string;
  readonly env: Env;
  /** Where the job's log lines go (CloudWatch through the process's stderr). */
  readonly stderr: Writable;
}

function isCommand(value: unknown): value is LambdaCommand {
  return COMMANDS.some((command) => command === value);
}

/** Checks the payload before anything else runs, so a bad one never reads a secret. */
export function parseMigrateEvent(event: unknown): MigrateEvent {
  const command: unknown = typeof event === 'object' && event !== null ? Reflect.get(event, 'command') : undefined;
  const tenant: unknown = typeof event === 'object' && event !== null ? Reflect.get(event, 'tenant') : undefined;
  if (!isCommand(command)) throw new Error(`command must be one of ${COMMANDS.join(', ')}`);
  if (typeof tenant !== 'string' || !isTenantName(tenant)) throw new Error(`tenant must be ${TENANT_NAME_RULE}`);
  return { command, tenant };
}

// Each write is one line or more; empty lines are dropped
function lineSink(onLine: (line: string) => void): Writable {
  return new Writable({
    write(chunk: Buffer | string, _encoding, done) {
      for (const line of String(chunk).split('\n')) if (line !== '') onLine(line);
      done();
    },
  });
}

export function createHandler(deps: HandlerDeps): (event: unknown) => Promise<MigrateResponse> {
  return async (event) => {
    const { command, tenant } = parseMigrateEvent(event);
    const secretsDir = await deps.materialize();
    if (secretsDir === undefined) throw new Error('SSM_PARAMETER_PREFIX is not set, so no passwords were read');
    const output: string[] = [];
    let lastError: string | undefined;
    const stdout = lineSink((line) => output.push(line));
    // The job's log lines still reach the logs; the last one is the error a failed run reports
    const stderr = lineSink((line) => {
      lastError = line;
      deps.stderr.write(`${line}\n`);
    });
    const env = { ...deps.env, SECRETS_DIR: secretsDir, TENANT: tenant };
    const { exitCode, traceId } = await deps.run([command], env, { folder: deps.folder, stdout, stderr });
    if (exitCode !== 0) {
      // The job's own error line: library errors redact URLs and never hold a password (FR-009)
      throw new Error(`db-migrate ${command} failed (exit ${exitCode}): ${lastError ?? 'no error line'}`);
    }
    return { status: 'ok', command, tenant, traceId, output };
  };
}

export const handler = createHandler({
  materialize: () => materializeSsmSecrets(),
  run: runJob,
  folder: dirname(fileURLToPath(import.meta.url)),
  env: process.env,
  stderr: process.stderr,
});
