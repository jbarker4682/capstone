import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FIN_READER, roleAccessOf } from 'platform-shared-fin-data';
import { createReplayCache, readContextSecret } from 'platform-shared-iam-data';
import { createLogger } from 'platform-shared-logging';
import { baseOfGroup, lazyDatabase, tenantLoginUrl } from 'platform-shared-postgres';
import { readSecretSource } from 'platform-shared-secrets';
import { startTracing, type Tracing } from 'platform-shared-telemetry';
import { readAppVersion } from './app-version.ts';
import { readConfig } from './config.ts';
import { MCP_PATH, mcpRoute } from './mcp-route.ts';
import { createAppServer, DEFAULT_ROUTES, shutdown } from './server.ts';

const SERVICE_NAME = 'platform-data-mcp-app';

function exitWith(errors: readonly string[]): never {
  for (const error of errors) {console.error(error);}
  process.exit(1);
}

const result = readConfig(process.env);
// The secrets are read through the source SECRET_SOURCE picks: the environment locally, Secrets Manager on AWS (ADR 0089)
const secretSource = readSecretSource(process.env);
// Nothing listens until the configuration is valid, every error at once (spec 009 data model "Platform app lifecycle")
if (!result.ok || 'errors' in secretSource) {
  exitWith([...(result.ok ? [] : result.errors), ...('errors' in secretSource ? secretSource.errors : [])]);
}
const config = result.config;
const source = secretSource.source;

let tracing: Tracing;
let appVersion: string;
try {
  appVersion = await readAppVersion(dirname(fileURLToPath(import.meta.url)));
  tracing = startTracing({ serviceName: SERVICE_NAME, serviceVersion: appVersion, env: process.env });
} catch (error) {
  exitWith([error instanceof Error ? error.message : String(error)]);
}

const logger = createLogger({ name: SERVICE_NAME, level: config.logLevel });

// The pool and the keys are made on first use: start checks only the settings, so the service runs (and answers
// /health) where no secret is reachable yet (T034)
// This service names its own login from DATABASE_URL's database, as platform-chat-app does, so both take one URL
const database = lazyDatabase(async () => ({
  url: tenantLoginUrl(config.databaseUrl, baseOfGroup(FIN_READER)),
  password: await source.get(config.finReaderPasswordSecret),
  readOnly: true,
}));
let secrets: Promise<readonly Uint8Array[]> | undefined;
const contextSecrets = [config.contextSecret, ...(config.contextPreviousSecret === undefined ? [] : [config.contextPreviousSecret])];
const route = mcpRoute({
  database: () => database.get(),
  secrets: () => {
    // A failed read is not kept, so the next request tries the secret source again
    secrets ??= Promise.all(contextSecrets.map((name) => readContextSecret(source, name))).catch((error: unknown) => {
      secrets = undefined;
      throw error;
    });
    return secrets;
  },
  replayCache: createReplayCache(),
  // fin's role access, derived from its schema declaration: this composition module hands it in and names no role
  roleAccess: roleAccessOf,
  appVersion,
  tableRowLimit: config.tableRowLimit,
  logger,
});
const server = createAppServer({ logger, routes: { ...DEFAULT_ROUTES, [MCP_PATH]: route }, flush: () => tracing.forceFlush() });

let stopping = false;
async function stop(signal: NodeJS.Signals): Promise<void> {
  if (stopping) {return;}
  stopping = true;
  logger.info('stopping', { signal });
  const code = await shutdown(server, config.shutdownTimeoutMs);
  if (code !== 0) {logger.error('shutdown timed out', { timeoutMs: config.shutdownTimeoutMs });}
  await database.close();
  // Sends the last spans before the process ends
  await tracing.shutdown();
  process.exit(code);
}

process.on('SIGTERM', (signal) => void stop(signal));
process.on('SIGINT', (signal) => void stop(signal));

server.listen(config.port, () => logger.info('listening', { port: config.port }));
