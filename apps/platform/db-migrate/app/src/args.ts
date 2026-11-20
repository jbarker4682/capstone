import { parseArgs } from 'node:util';
import type { Command } from './config.ts';

export const USAGE = 'usage: node main.js <secrets-init --tenant <name> | bootstrap | migrate | install | seed | reset | recreate>';

export type JobArgs = { command: 'secrets-init'; tenant: string } | { command: Exclude<Command, 'secrets-init'> };

function isCommand(value: string | undefined): value is Command {
  return (
    value === 'secrets-init' ||
    value === 'bootstrap' ||
    value === 'migrate' ||
    value === 'install' ||
    value === 'seed' ||
    value === 'reset' ||
    value === 'recreate'
  );
}

/** One command; only `secrets-init` takes an option. Anything else is refused with the usage line. */
export function parseJobArgs(argv: readonly string[]): JobArgs {
  const [command, ...rest] = argv;
  if (!isCommand(command)) throw new Error(USAGE);
  let tenant: string | undefined;
  try {
    const { values } = parseArgs({
      args: rest,
      options: command === 'secrets-init' ? { tenant: { type: 'string' } } : {},
      strict: true,
      allowPositionals: false,
    });
    tenant = typeof values['tenant'] === 'string' ? values['tenant'] : undefined;
  } catch (error) {
    // A fixed reason: the parser's message echoes the argument, which may be a secret pasted in the wrong place
    const reason = command === 'secrets-init' ? 'secrets-init takes only --tenant <name>' : `${command} takes no options`;
    throw new Error(`${reason}\n${USAGE}`, { cause: error });
  }
  if (command !== 'secrets-init') return { command };
  if (tenant === undefined) throw new Error(`secrets-init needs --tenant <name>\n${USAGE}`);
  return { command, tenant };
}
