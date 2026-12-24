import { dirname } from 'node:path';
import { Writable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { isTenantName, TENANT_NAME_RULE } from 'platform-shared-postgres';
import type { Env } from 'runtime-agnostic-shared-config';
import type { UrlKey } from './config.ts';
import { commandsUsing, isCommand, JOB_COMMANDS, type Command } from './job-commands.ts';
import { runJob, type JobIo, type JobResult } from './job.ts';

/** The invoke payload (spec 013 contract AWS 3.2). */
export interface MigrateEvent {
  readonly command: Command;
  readonly tenant: string;
}

/** What a successful run returns to `Invoke`: the job's stdout lines and the run's trace id. */
export interface MigrateResponse {
  readonly status: 'ok';
  readonly command: Command;
  readonly tenant: string;
  readonly traceId: string | undefined;
  readonly output: string[];
}

/** What the handler calls; the two handlers below pass the real ones, tests pass fakes. */
export interface HandlerDeps {
  /** The URL this function's commands read: it runs only those (ADR 0098). */
  readonly uses: UrlKey;
  readonly run: (argv: readonly string[], env: Env, io: JobIo) => Promise<JobResult>;
  /** The build output folder: package.json and migrations/ sit beside lambda-handler.js. */
  readonly folder: string;
  readonly env: Env;
  /** Where the job's log lines go (CloudWatch through the process's stderr). */
  readonly stderr: Writable;
}

/**
 * Checks the payload before anything else runs, so a bad one never reads a secret. The command check is the job's
 * own registry, so `invoke-migrate` holds no list of its own; a function refuses every command that reads the other
 * URL, so the routine function never runs an admin command (ADR 0098).
 */
export function parseMigrateEvent(event: unknown, uses: UrlKey): MigrateEvent {
  const command: unknown = typeof event === 'object' && event !== null ? Reflect.get(event, 'command') : undefined;
  const tenant: unknown = typeof event === 'object' && event !== null ? Reflect.get(event, 'tenant') : undefined;
  if (!isCommand(command) || JOB_COMMANDS[command].uses !== uses) {throw new Error(`command must be one of ${commandsUsing(uses).join(', ')}`);}
  if (typeof tenant !== 'string' || !isTenantName(tenant)) {throw new Error(`tenant must be ${TENANT_NAME_RULE}`);}
  return { command, tenant };
}

// Each write is one line or more; empty lines are dropped
function lineSink(onLine: (line: string) => void): Writable {
  return new Writable({
    write(chunk: Buffer | string, _encoding, done) {
      for (const line of String(chunk).split('\n')) {if (line !== '') {onLine(line);}}
      done();
    },
  });
}

export function createHandler(deps: HandlerDeps): (event: unknown) => Promise<MigrateResponse> {
  return async (event) => {
    const { command, tenant } = parseMigrateEvent(event, deps.uses);
    const output: string[] = [];
    let lastError: string | undefined;
    const stdout = lineSink((line) => output.push(line));
    // The job's log lines still reach the logs; the last one is the error a failed run reports
    const stderr = lineSink((line) => {
      lastError = line;
      deps.stderr.write(`${line}\n`);
    });
    // The job reads its passwords through the secret source its settings name (Secrets Manager on AWS, ADR 0089)
    const env = { ...deps.env, TENANT: tenant };
    const { exitCode, traceId } = await deps.run([command], env, { folder: deps.folder, stdout, stderr });
    if (exitCode !== 0) {
      // The job's own error line: library errors redact URLs and never hold a password (FR-009)
      throw new Error(`db-migrate ${command} failed (exit ${exitCode}): ${lastError ?? 'no error line'}`);
    }
    return { status: 'ok', command, tenant, traceId, output };
  };
}

function handlerFor(uses: UrlKey): (event: unknown) => Promise<MigrateResponse> {
  return createHandler({ uses, run: runJob, folder: dirname(fileURLToPath(import.meta.url)), env: process.env, stderr: process.stderr });
}

/** The routine function's entry: `migrate`, `seed`, `reset` and `go-live`, with no admin secret (ADR 0098). */
export const routineHandler = handlerFor('databaseUrl');

/** The break-glass admin function's entry: the commands that connect as the admin, run only by the owner. */
export const adminHandler = handlerFor('adminUrl');
