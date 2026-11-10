import { createLogger, type Logger } from 'platform-shared-logging';
import { ownerFromSetting } from './api/owner.ts';
import { readConfig, type AppConfig, type Env } from './config.ts';
import { createAppServer, shutdown } from './server.ts';

export type Command = 'serve' | 'usage';

export const USAGE = 'usage: node main.js';

/** No argument serves; migrations belong to the migration job, not to this service (FR-028). */
export function parseCommand(args: readonly string[]): Command {
  return args.length === 0 ? 'serve' : 'usage';
}

function serve(config: AppConfig, logger: Logger): void {
  const server = createAppServer({ logger, ownerOf: ownerFromSetting(config.ownerId) });
  let stopping = false;
  async function stop(signal: NodeJS.Signals): Promise<void> {
    if (stopping) return;
    stopping = true;
    logger.info('stopping', { signal });
    const code = await shutdown(server, config.shutdownTimeoutMs);
    if (code !== 0) logger.error('shutdown timed out', { timeoutMs: config.shutdownTimeoutMs });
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
  serve(result.config, createLogger({ name: 'platform-chat-app', level: result.config.logLevel }));
}
