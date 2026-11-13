import { createLogger, type Logger } from 'platform-shared-logging';
import { relayedSpan, relayResource, startTracing, type Tracing } from 'platform-shared-telemetry';
import { ownerFromSetting } from './api/owner.ts';
import { createTokenBucket } from './api/rate-limit.ts';
import { tracesRoute } from './api/traces.ts';
import { readConfig, type AppConfig, type Env } from './config.ts';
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

function serve(config: AppConfig, logger: Logger, tracing: Tracing): void {
  const traces = tracesRoute({
    relay: (spans) => tracing.exportSpans(spans.map((span) => relayedSpan(span, BROWSER))),
    // 60 a minute with bursts of 10 (spec 013 contracts/aws-infra-and-cli.md 4.3)
    limiter: createTokenBucket({ capacity: 10, refillPerSecond: 1 }),
  });
  const server = createAppServer({
    logger,
    ownerOf: ownerFromSetting(config.ownerId),
    routes: [...DEFAULT_ROUTES, traces],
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
  // Nothing runs until the settings are valid (spec 009 data model "Platform app lifecycle")
  const result = readConfig(env);
  if (!result.ok) exitWith(result.errors);
  let tracing: Tracing;
  try {
    tracing = startTracing({ serviceName: SERVICE_NAME, env });
  } catch (error) {
    exitWith([error instanceof Error ? error.message : String(error)]);
  }
  serve(result.config, createLogger({ name: SERVICE_NAME, level: result.config.logLevel }), tracing);
}
