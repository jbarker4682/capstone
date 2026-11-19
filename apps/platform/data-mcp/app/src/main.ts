import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FIN_READER } from 'platform-shared-fin-data';
import { createReplayCache, readContextSecret } from 'platform-shared-iam-data';
import { createLogger } from 'platform-shared-logging';
import { baseOfGroup, createDatabase, materializeSsmFiles, tenantLoginUrl, type Database } from 'platform-shared-postgres';
import { startTracing, type Tracing } from 'platform-shared-telemetry';
import { readAppVersion } from './app-version.ts';
import { readConfig } from './config.ts';
import { MCP_PATH, mcpRoute } from './mcp-route.ts';
import { createAppServer, DEFAULT_ROUTES, shutdown } from './server.ts';

const SERVICE_NAME = 'platform-data-mcp-app';

function exitWith(errors: readonly string[]): never {
  for (const error of errors) console.error(error);
  process.exit(1);
}

// On AWS the password and context secret files come from SSM before anything reads them, so they exist before the
// web adapter's readiness check passes; unset locally, where the files are already there (Phase 7 plan P5 step 4)
try {
  await materializeSsmFiles();
} catch (error) {
  exitWith([error instanceof Error ? error.message : String(error)]);
}

const result = readConfig(process.env);
// Nothing listens until the configuration is valid (spec 009 data model "Platform app lifecycle")
if (!result.ok) exitWith(result.errors);
const config = result.config;

let tracing: Tracing;
let appVersion: string;
try {
  appVersion = await readAppVersion(dirname(fileURLToPath(import.meta.url)));
  tracing = startTracing({ serviceName: SERVICE_NAME, serviceVersion: appVersion, env: process.env });
} catch (error) {
  exitWith([error instanceof Error ? error.message : String(error)]);
}

const logger = createLogger({ name: SERVICE_NAME, level: config.logLevel });

// The pool and the secret are made on first use: start checks only the settings, so the service runs (and answers
// /health) where neither file exists yet, as the e2e starters run it until they get real secrets (T034)
let database: Database | undefined;
let secrets: Promise<readonly Uint8Array[]> | undefined;
const secretFiles = [config.internalContextSecretFile, ...(config.internalContextPreviousSecretFile === undefined ? [] : [config.internalContextPreviousSecretFile])];
const route = mcpRoute({
  // This service names its own login from DATABASE_URL's database, as platform-chat-app does, so both take one URL
  database: () =>
    (database ??= createDatabase({ url: tenantLoginUrl(config.databaseUrl, baseOfGroup(FIN_READER)), passwordFile: config.finReaderPasswordFile, readOnly: true })),
  secrets: () => {
    // A failed read is not kept, so the next request tries the files again
    secrets ??= Promise.all(secretFiles.map((file) => readContextSecret(file))).catch((error: unknown) => {
      secrets = undefined;
      throw error;
    });
    return secrets;
  },
  replayCache: createReplayCache(),
  appVersion,
  tableRowLimit: config.tableRowLimit,
  logger,
});
const server = createAppServer({ logger, routes: { ...DEFAULT_ROUTES, [MCP_PATH]: route }, flush: () => tracing.forceFlush() });

let stopping = false;
async function stop(signal: NodeJS.Signals): Promise<void> {
  if (stopping) return;
  stopping = true;
  logger.info('stopping', { signal });
  const code = await shutdown(server, config.shutdownTimeoutMs);
  if (code !== 0) logger.error('shutdown timed out', { timeoutMs: config.shutdownTimeoutMs });
  await database?.close();
  // Sends the last spans before the process ends
  await tracing.shutdown();
  process.exit(code);
}

process.on('SIGTERM', (signal) => void stop(signal));
process.on('SIGINT', (signal) => void stop(signal));

server.listen(config.port, () => logger.info('listening', { port: config.port }));
