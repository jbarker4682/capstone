import { COMMANDS, type Command } from './config.ts';
import { isPersonaLogin, PERSONA_LOGINS, type PersonaLogin } from './personas.ts';

/** The options a command takes, as the usage line shows them; a command not listed takes none. */
export const OPTIONS: Readonly<Partial<Record<Command, string>>> = { reset: '[--persona <login>]' };

const PERSONA_OPTION = '--persona';

const withOptions = (command: Command): string => [command, OPTIONS[command]].filter((part) => part !== undefined).join(' ');

export const USAGE = `usage: node main.js <${COMMANDS.map(withOptions).join(' | ')}>`;

/** The refusal of an unknown login, built from the persona registry; the value given is never part of it. */
export const PERSONA_REFUSAL = `${PERSONA_OPTION} must be one of ${PERSONA_LOGINS.join(', ')}`;

export interface JobArgs {
  readonly command: Command;
  readonly persona?: PersonaLogin;
}

function commandOf(value: string | undefined): Command | undefined {
  return COMMANDS.find((command) => command === value);
}

/**
 * One command, alone or with the options `OPTIONS` lists for it (`--persona <login>`). Anything else is refused with
 * the usage line. A fixed reason in every refusal: an extra argument may be a secret pasted in the wrong place, so it
 * is never echoed.
 */
export function parseJobArgs(argv: readonly string[]): JobArgs {
  const [name, ...rest] = argv;
  const command = commandOf(name);
  if (command === undefined) throw new Error(USAGE);
  if (rest.length === 0) return { command };
  const options = OPTIONS[command];
  if (options === undefined) throw new Error(`${command} takes no options\n${USAGE}`);
  const [flag, value, ...extra] = rest;
  if (flag !== PERSONA_OPTION || value === undefined || extra.length > 0) throw new Error(`${command} takes only ${options}\n${USAGE}`);
  if (!isPersonaLogin(value)) throw new Error(`${PERSONA_REFUSAL}\n${USAGE}`);
  return { command, persona: value };
}
