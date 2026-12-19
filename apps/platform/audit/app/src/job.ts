import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Writable } from 'node:stream';
import { SYSTEM_AUDIT_USER_ID, withDataContext } from 'platform-shared-iam-data';
import { createLogger, withRequestContext } from 'platform-shared-logging';
import { createDatabase, DatabaseQueryError, type Database } from 'platform-shared-postgres';
import { readSecretSource } from 'platform-shared-secrets';
import type { Env } from 'runtime-agnostic-shared-config';
import { parseExportArgs, type ExportArgs } from './args.ts';
import { readConfig } from './config.ts';
import { exportTrail } from './export-trail.ts';

/** The app id the export's own read records (iam.apps). */
export const APP_ID = 'platform-audit-app';

/** Where a run reads its version, and where it writes; `main.ts` passes the process's own. */
export interface ExportIo {
  /** The build output folder: the package.json beside main.js holds the version. */
  readonly folder: string;
  readonly stdout: Writable;
  readonly stderr: Writable;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** The app version: `version` in the package.json beside main.js, which tools-build writes from the app's own. */
async function readAppVersion(folder: string): Promise<string> {
  const manifest: unknown = JSON.parse(await readFile(join(folder, 'package.json'), 'utf8'));
  if (typeof manifest === 'object' && manifest !== null && 'version' in manifest && typeof manifest.version === 'string') {
    return manifest.version;
  }
  throw new Error('the package.json beside main.js has no version');
}

/**
 * One run of the export (contracts/cli.md): one JSON document `{ query, events }` on stdout, log lines on stderr;
 * returns the exit code. Log lines name what was exported by kind and count only, never a value.
 */
export async function runExport(argv: readonly string[], env: Env, io: ExportIo): Promise<number> {
  const printError = (line: string) => io.stderr.write(`${line}\n`);
  let args: ExportArgs;
  try {
    args = parseExportArgs(argv);
  } catch (error) {
    printError(errorMessage(error));
    return 1;
  }
  const result = readConfig(env);
  // The password is read through the source SECRET_SOURCE picks: the environment locally, Secrets Manager on AWS
  const secretSource = readSecretSource(env);
  if (!result.ok || 'errors' in secretSource) {
    for (const error of [...(result.ok ? [] : result.errors), ...('errors' in secretSource ? secretSource.errors : [])]) {printError(error);}
    return 1;
  }
  const { databaseUrl, passwordSecret, logLevel } = result.config;
  const logger = createLogger({ name: APP_ID, level: logLevel, stream: io.stderr });
  const traceId = randomBytes(16).toString('hex');
  return withRequestContext(traceId, async () => {
    logger.info('export', { by: args.by, traceId });
    let database: Database | undefined;
    try {
      database = createDatabase({ url: databaseUrl, password: await secretSource.source.get(passwordSecret) });
      const appVersion = await readAppVersion(io.folder);
      const context = { userId: SYSTEM_AUDIT_USER_ID, appId: APP_ID, appVersion, traceId };
      const events = await withDataContext(database, context, (tx) => exportTrail(tx, args));
      io.stdout.write(`${JSON.stringify({ query: args.query, events })}\n`);
      logger.info('exported', { by: args.by, events: events.length });
      return 0;
    } catch (error) {
      // Library errors redact URLs and never hold a password (FR-009); the code says why without values
      const code = error instanceof DatabaseQueryError ? error.code : undefined;
      logger.error('failed', { by: args.by, error: errorMessage(error), ...(code !== undefined && { code }) });
      return 1;
    } finally {
      await database?.close();
    }
  });
}
