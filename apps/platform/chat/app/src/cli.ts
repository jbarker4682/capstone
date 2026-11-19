import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CHAT_WRITER, chatDomain } from 'platform-shared-chat-data';
import { changesSince, FIN_READER, finDatasets, finDomain, recordHistory } from 'platform-shared-fin-data';
import { readContextSecret } from 'platform-shared-iam-data';
import { createLogger, type Logger } from 'platform-shared-logging';
import { baseOfGroup, createDatabase, materializeSsmFiles, orchestratorBase, tenantLoginUrl, type Database } from 'platform-shared-postgres';
import { relayedSpan, relayResource, sigv4Fetch, startTracing, type SignedFetch, type Tracing } from 'platform-shared-telemetry';
import { actionsRoute } from './api/actions.ts';
import { conversationsRoutes } from './api/conversations.ts';
import { historyRoute } from './api/history.ts';
import { ownerFromSetting } from './api/owner.ts';
import { createRateLimiter, rateLimited, type RateLimiter } from './api/rate-limit.ts';
import { refreshRoute } from './api/refresh.ts';
import { tracesRoute } from './api/traces.ts';
import { turnsRoute } from './api/turns.ts';
import { createMcpDataTools } from './agent/data-tools.ts';
import { readAppVersion } from './app-version.ts';
import { readConfig, type AppConfig, type Env } from './config.ts';
import { createModel, type Model } from './model.ts';
import { publishedActions } from './published-actions.ts';
import { createAppServer, DEFAULT_ROUTES, shutdown } from './server.ts';

export type Command = 'serve' | 'usage';

export const USAGE = 'usage: node main.js';

/** No argument serves; migrations belong to the migration job, not to this service (FR-028). */
export function parseCommand(args: readonly string[]): Command {
  return args.length === 0 ? 'serve' : 'usage';
}

export const SERVICE_NAME = 'platform-chat-app';

// Relayed browser spans are named after the browser app, so X-Ray shows them as their own service
const BROWSER = relayResource('capstone-browser');

// The pools, the secret, and the model are made on first use: start checks only the settings, so the service runs (and
// answers /health and /traces) where none of them is reachable yet, as the e2e and smoke starters run it until they
// get real secrets (T033). Each pool connects as its own tenant login, named from DATABASE_URL's database.
// This is the composition point: the only module that names a domain. It hands the routes the domain's datasets, the
// actions they publish and its readers, so the rest of the service works on any datasets (#222)
function chatRoutes(config: AppConfig, logger: Logger, appVersion: string, limit: () => RateLimiter, dataMcpFetch: SignedFetch | undefined) {
  let chatApp: Database | undefined;
  let orchestrator: Database | undefined;
  let finReader: Database | undefined;
  let model: Model | undefined;
  let secret: Promise<Uint8Array> | undefined;
  const contextSecret = (): Promise<Uint8Array> => {
    // A failed read is not kept, so the next request tries the file again
    secret ??= readContextSecret(config.internalContextSecretFile).catch((error: unknown) => {
      secret = undefined;
      throw error;
    });
    return secret;
  };
  const database = () =>
    (chatApp ??= createDatabase({ url: tenantLoginUrl(config.databaseUrl, baseOfGroup(CHAT_WRITER)), passwordFile: config.chatAppPasswordFile }));
  // Read-only like the MCP server's pool of the same login: it reads change events, never writes
  const reader = () =>
    (finReader ??= createDatabase({ url: tenantLoginUrl(config.databaseUrl, baseOfGroup(FIN_READER)), passwordFile: config.finReaderPasswordFile, readOnly: true }));
  const dataTools = async (signing: { readonly userId: string; readonly traceparent: string }, signal?: AbortSignal) =>
    createMcpDataTools(config.dataMcpUrl, { ...signing, secret: await contextSecret(), ...(dataMcpFetch !== undefined && { fetch: dataMcpFetch }) }, signal);
  // The same object describe_datasets returns, so every check agrees with what the model was offered
  const surface = { currency: config.currency, timeZone: config.timeZone, datasets: finDatasets, actions: publishedActions(finDatasets) };
  return [
    ...conversationsRoutes({ database, reader, changesSince, appVersion, surface }),
    // Each POST that reaches the model or a database draws on its own bucket, so one route's burst never uses up
    // another's tokens (FR-038; Refresh too, Phase 6 Q2)
    rateLimited(refreshRoute({ database, dataTools, appVersion, surface, logger }), limit()),
    historyRoute({ reader, datasets: finDatasets, readHistory: recordHistory, appVersion, logger }),
    rateLimited(
      turnsRoute({
        database,
        model: () => (model ??= createModel(config.model)),
        dataTools,
        appVersion,
        promptMaxLength: config.promptMaxLength,
        agentMaxSteps: config.agentMaxSteps,
        modelTimeoutMs: config.modelTimeoutMs,
        surface,
        logger,
      }),
      limit(),
    ),
    rateLimited(
      actionsRoute({
        database,
        // The one login that may switch to both the fin and the chat writer group, for a submit's unit of work (ADR 0070)
        orchestrator: () =>
          (orchestrator ??= createDatabase({
            url: tenantLoginUrl(config.databaseUrl, orchestratorBase([chatDomain.name, finDomain.name])),
            passwordFile: config.chatFinOrchestratorPasswordFile,
          })),
        dataTools,
        appVersion,
        surface,
        logger,
      }),
      limit(),
    ),
  ];
}

function serve(config: AppConfig, logger: Logger, tracing: Tracing, appVersion: string, dataMcpFetch: SignedFetch | undefined): void {
  const limit = (): RateLimiter => createRateLimiter({ capacity: config.rateLimitBurst, refillPerSecond: config.rateLimitPerMinute / 60 });
  const traces = rateLimited(tracesRoute({ relay: (spans) => tracing.exportSpans(spans.map((span) => relayedSpan(span, BROWSER))) }), limit());
  const server = createAppServer({
    logger,
    ownerOf: ownerFromSetting(config.ownerId),
    routes: [...DEFAULT_ROUTES, traces, ...chatRoutes(config, logger, appVersion, limit, dataMcpFetch)],
    flush: () => tracing.forceFlush(),
  });
  let stopping = false;
  async function stop(signal: NodeJS.Signals): Promise<void> {
    if (stopping) return;
    stopping = true;
    logger.info('stopping', { signal });
    const code = await shutdown(server, config.shutdownTimeoutMs);
    if (code !== 0) logger.error('shutdown timed out', { timeoutMs: config.shutdownTimeoutMs });
    // Sends the last spans before the process ends
    await tracing.shutdown();
    process.exit(code);
  }
  process.on('SIGTERM', (signal) => void stop(signal));
  process.on('SIGINT', (signal) => void stop(signal));
  server.listen(config.port, () => logger.info('listening', { port: config.port }));
}

function exitWith(errors: readonly string[]): never {
  for (const error of errors) console.error(error);
  process.exit(1);
}

export async function main(args: readonly string[], env: Env): Promise<void> {
  if (parseCommand(args) === 'usage') {
    console.error(USAGE);
    process.exit(1);
  }
  // On AWS the password and context secret files come from SSM before anything reads them, so they exist before the
  // web adapter's readiness check passes; unset locally, where the files are already there (Phase 7 plan P5 step 4)
  try {
    await materializeSsmFiles({ env });
  } catch (error) {
    exitWith([error instanceof Error ? error.message : String(error)]);
  }
  // Nothing runs until the settings are valid (spec 009 data model "Platform app lifecycle")
  const result = readConfig(env);
  if (!result.ok) exitWith(result.errors);
  // The data service's AWS_IAM Function URL takes SigV4 for the lambda service, in the Region Lambda gives this function
  const region = env['AWS_REGION'];
  if (result.config.dataMcpAuth === 'aws_iam' && (region === undefined || region === '')) exitWith(['AWS_REGION is required when DATA_MCP_AUTH is aws_iam']);
  const dataMcpFetch = result.config.dataMcpAuth === 'aws_iam' && region !== undefined ? sigv4Fetch({ service: 'lambda', region }) : undefined;
  let tracing: Tracing;
  let appVersion: string;
  try {
    appVersion = await readAppVersion(dirname(fileURLToPath(import.meta.url)));
    tracing = startTracing({ serviceName: SERVICE_NAME, serviceVersion: appVersion, env });
  } catch (error) {
    exitWith([error instanceof Error ? error.message : String(error)]);
  }
  serve(result.config, createLogger({ name: SERVICE_NAME, level: result.config.logLevel }), tracing, appVersion, dataMcpFetch);
}
