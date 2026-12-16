import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CHAT_WRITER, chatDomain } from 'platform-shared-chat-data';
import { changesSince, FIN_READER, finDatasets, finDefaultMessages, finDomain, recordHistory } from 'platform-shared-fin-data';
import { auditDefaultMessages, readContextSecret } from 'platform-shared-iam-data';
import { createLogger, type Logger } from 'platform-shared-logging';
import { readParameterSource } from 'platform-shared-parameters';
import { baseOfGroup, lazyDatabase, orchestratorBase, tenantLoginUrl, type Database, type LazyDatabase } from 'platform-shared-postgres';
import { readSecretSource } from 'platform-shared-secrets';
import {
  AI_PROVIDER,
  SERVICE_PROVIDER_FACTORIES,
  ServiceProviderRegistry,
  type ServiceProvider,
  type ServiceProviderFactory,
} from 'platform-shared-service-providers';
import { relayedSpan, relayResource, sigv4Fetch, startTracing, type SignedFetch, type Tracing } from 'platform-shared-telemetry';
import { readSetting, type Env, type ParameterSource, type Setting } from 'runtime-agnostic-shared-config';
import type { SecretSource } from 'runtime-agnostic-shared-secret-contracts';
import { actionsRoute } from './api/actions.ts';
import { conversationsRoutes } from './api/conversations.ts';
import { historyRoute } from './api/history.ts';
import { meRoute } from './api/me.ts';
import { createRateLimiter, rateLimited, type RateLimiter } from './api/rate-limit.ts';
import { refreshRoute } from './api/refresh.ts';
import { tracesRoute } from './api/traces.ts';
import { turnsRoute, type DataSigning } from './api/turns.ts';
import { createMcpDataTools } from './agent/data-tools.ts';
import { readAppVersion } from './app-version.ts';
import type { AuthInputs, AuthOption, AuthStrategy } from './auth/auth-strategy.ts';
import { cognitoAuth } from './auth/cognito/cognito-auth.ts';
import { localAuth } from './auth/local/local-auth.ts';
import { selectAuth } from './auth/select-auth.ts';
import { MODEL_CALLS_PER_DAY, readConfig, type AppConfig } from './config.ts';
import { liveSetting } from './live-setting.ts';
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

// Widened to a plain record so `AI_PROVIDER`'s value can index it after the check, without a cast
const FACTORIES: Readonly<Record<string, ServiceProviderFactory>> = SERVICE_PROVIDER_FACTORIES;

/** `AI_PROVIDER`: one of the service provider factories' keys (ADR 0088, ADR 0107). */
const SERVICE_PROVIDER: Setting<string> = {
  name: AI_PROVIDER,
  parse: (raw) => (Object.hasOwn(FACTORIES, raw) ? raw : undefined),
  expected: `one of the providers: ${Object.keys(FACTORIES).join(', ')}`,
};

/**
 * The sign-in options, by `AUTH_MODE` value: the one place they are named (Principle VII, ADR 0081). The demo stack
 * picks `cognito`; local runs, the functional harnesses and the e2e servers pick `local`.
 */
export const AUTH_OPTIONS = { cognito: cognitoAuth, local: localAuth } satisfies Readonly<Record<string, AuthOption>>;

/** A tenant login's pool, made on first use, with its password from the secret source (ADR 0089). */
function poolOf(config: AppConfig, secrets: SecretSource) {
  return (login: string, passwordSecret: string, readOnly = false): LazyDatabase =>
    lazyDatabase(async () => ({ url: tenantLoginUrl(config.databaseUrl, login), password: await secrets.get(passwordSecret), readOnly }));
}

// The pools, the secret, and the model are made on first use: start checks only the settings, so the service runs (and
// answers /health and /traces) where none of them is reachable yet (T033). Each pool connects as its own tenant login,
// named from DATABASE_URL's database, with the password the secret source holds for it (ADR 0089).
// This is the composition point: the only module that names a domain. It hands the routes the domain's datasets, the
// actions they publish and its readers, so the rest of the service works on any datasets (#222). The service provider
// is chosen by AI_PROVIDER and AI_MODEL from SERVICE_PROVIDER_FACTORIES, so no provider is named here (ADR 0088, ADR
// 0107). `reader` is the fin reader's pool, which the sign-in lookup shares
function chatRoutes(
  config: AppConfig,
  secrets: SecretSource,
  serviceProvider: ServiceProvider,
  parameters: ParameterSource,
  reader: () => Promise<Database>,
  logger: Logger,
  appVersion: string,
  limit: () => RateLimiter,
  dataMcpFetch: SignedFetch | undefined,
) {
  let secret: Promise<Uint8Array> | undefined;
  const contextSecret = (): Promise<Uint8Array> => {
    // A failed read is not kept, so the next request tries the secret source again
    secret ??= readContextSecret(secrets, config.contextSecret).catch((error: unknown) => {
      secret = undefined;
      throw error;
    });
    return secret;
  };
  const pool = poolOf(config, secrets);
  const chatApp = pool(baseOfGroup(CHAT_WRITER), config.chatAppPasswordSecret);
  // The one login that may switch to both the fin and the chat writer group, for a submit's unit of work (ADR 0070)
  const orchestrator = pool(orchestratorBase([chatDomain.name, finDomain.name]), config.chatFinOrchestratorPasswordSecret);
  const database = () => chatApp.get();
  // The user and role signed into each data service call are the server-resolved caller's (spec 014 FR-011)
  const dataTools = async (signing: DataSigning, signal?: AbortSignal) =>
    createMcpDataTools(config.dataMcpUrl, { ...signing, secret: await contextSecret(), ...(dataMcpFetch !== undefined && { fetch: dataMcpFetch }) }, signal);
  // The same object describe_datasets returns, so every check agrees with what the model was offered, and the labels
  // of its columns: the audit columns' shared messages and fin's own, registered here alone (#328)
  const surface = {
    currency: config.currency,
    timeZone: config.timeZone,
    datasets: finDatasets,
    actions: publishedActions(finDatasets),
    messages: { ...auditDefaultMessages, ...finDefaultMessages },
  };
  return [
    ...conversationsRoutes({ database, reader, changesSince, appVersion, surface }),
    // Each POST that reaches the model or a database draws on its own bucket, so one route's burst never uses up
    // another's tokens (FR-038; Refresh too, Phase 6 Q2)
    rateLimited(refreshRoute({ database, dataTools, appVersion, surface, logger }), limit()),
    historyRoute({ reader, datasets: finDatasets, readHistory: recordHistory, appVersion, logger }),
    rateLimited(
      turnsRoute({
        database,
        serviceProvider,
        dataTools,
        appVersion,
        promptMaxLength: config.promptMaxLength,
        agentMaxSteps: config.agentMaxSteps,
        modelTimeoutMs: config.modelTimeoutMs,
        modelCallsPerDay: liveSetting(parameters, MODEL_CALLS_PER_DAY, logger),
        surface,
        logger,
      }),
      limit(),
    ),
    rateLimited(
      actionsRoute({
        database,
        orchestrator: () => orchestrator.get(),
        dataTools,
        appVersion,
        surface,
        logger,
      }),
      limit(),
    ),
  ];
}

/** Every checked setting, ready to start the service. */
export interface Settings {
  readonly config: AppConfig;
  /** The secret source the service provider and the pools read from (ADR 0089). */
  readonly secrets: SecretSource;
  /** The service provider `AI_PROVIDER` and `AI_MODEL` picked; its client is created on first use. */
  readonly serviceProvider: ServiceProvider;
  /** Where live settings are read on each use: the environment locally, Parameter Store on AWS (ADR 0094). */
  readonly parameters: ParameterSource;
  /** The sign-in option `AUTH_MODE` picked, built once the logger and the pools exist. */
  readonly auth: (inputs: AuthInputs) => AuthStrategy;
}

function serve(
  { config, secrets, serviceProvider, parameters, auth: buildAuth }: Settings,
  logger: Logger,
  tracing: Tracing,
  appVersion: string,
  dataMcpFetch: SignedFetch | undefined,
): void {
  ServiceProviderRegistry.register(serviceProvider);
  const limit = (): RateLimiter => createRateLimiter({ capacity: config.rateLimitBurst, refillPerSecond: config.rateLimitPerMinute / 60 });
  const traces = rateLimited(tracesRoute({ relay: (spans) => tracing.exportSpans(spans.map((span) => relayedSpan(span, BROWSER))) }), limit());
  // Read-only like the MCP server's pool of the same login: it reads change events and the sign-in lookup, never writes
  const finReader = poolOf(config, secrets)(baseOfGroup(FIN_READER), config.finReaderPasswordSecret, true);
  const reader = () => finReader.get();
  const auth = buildAuth({ people: reader, logger });
  const server = createAppServer({
    logger,
    resolveCaller: (request) => auth.resolve(request),
    routes: [
      ...DEFAULT_ROUTES,
      traces,
      // The sign-in option's session routes, each on its own bucket shared by all anonymous callers (Phase 3 D6)
      ...auth.routes.map((route) => rateLimited(route, limit())),
      meRoute(),
      ...chatRoutes(config, secrets, serviceProvider, parameters, reader, logger, appVersion, limit, dataMcpFetch),
    ],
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

/**
 * The service's settings, the secret source, the parameter source, the service provider and the sign-in option, with
 * every error from the five at once (FR-012a).
 */
export function readSettings(env: Env): Settings | { errors: string[] } {
  const result = readConfig(env);
  const secrets = readSecretSource(env);
  const parameters = readParameterSource(env);
  const provider = readSetting(env, SERVICE_PROVIDER);
  const factory = 'value' in provider ? FACTORIES[provider.value] : undefined;
  // The chosen factory checks AI_MODEL and its provider's own settings, so their errors join the rest
  const ai = factory === undefined ? { errors: 'error' in provider ? [provider.error] : [`${AI_PROVIDER} names no provider`] } : factory(env);
  const auth = selectAuth(env, AUTH_OPTIONS);
  if (result.ok && 'source' in secrets && 'source' in parameters && 'build' in ai && auth.ok) {
    return {
      config: result.config,
      secrets: secrets.source,
      serviceProvider: ai.build({ secrets: secrets.source, timeoutInMs: result.config.modelTimeoutMs }),
      parameters: parameters.source,
      auth: auth.build,
    };
  }
  return {
    errors: [
      ...(result.ok ? [] : result.errors),
      ...('errors' in secrets ? secrets.errors : []),
      ...('errors' in parameters ? parameters.errors : []),
      ...('errors' in ai ? ai.errors : []),
      ...(auth.ok ? [] : auth.errors),
    ],
  };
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
  // Nothing runs until the settings are valid (spec 009 data model "Platform app lifecycle")
  const result = readSettings(env);
  if ('errors' in result) exitWith(result.errors);
  const { config } = result;
  // The data service's AWS_IAM Function URL takes SigV4 for the lambda service, in the Region Lambda gives this function
  const region = env['AWS_REGION'];
  if (config.dataMcpAuth === 'aws_iam' && (region === undefined || region === '')) exitWith(['AWS_REGION is required when DATA_MCP_AUTH is aws_iam']);
  const dataMcpFetch = config.dataMcpAuth === 'aws_iam' && region !== undefined ? sigv4Fetch({ service: 'lambda', region }) : undefined;
  let tracing: Tracing;
  let appVersion: string;
  try {
    appVersion = await readAppVersion(dirname(fileURLToPath(import.meta.url)));
    tracing = startTracing({ serviceName: SERVICE_NAME, serviceVersion: appVersion, env });
  } catch (error) {
    exitWith([error instanceof Error ? error.message : String(error)]);
  }
  serve(result, createLogger({ name: SERVICE_NAME, level: config.logLevel }), tracing, appVersion, dataMcpFetch);
}
