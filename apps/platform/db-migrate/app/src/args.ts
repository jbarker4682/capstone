import type { RunCommand } from './job-command.ts';
import { COMMANDS, isCommand, JOB_COMMANDS, type Command } from './job-commands.ts';

const withOptions = (command: Command): string => [command, JOB_COMMANDS[command].usage].filter((part) => part !== undefined).join(' ');

export const USAGE = `usage: node main.js <${COMMANDS.map(withOptions).join(' | ')}>`;

export interface JobArgs {
  readonly command: Command;
  /** The command's work, its options already checked by the command. */
  readonly run: RunCommand;
}

/**
 * One command, alone or with the options it takes (its `usage`), which the command itself checks. Anything else is
 * refused with the usage line. A fixed reason in every refusal: an extra argument may be a secret pasted in the wrong
 * place, so it is never echoed.
 */
export function parseJobArgs(argv: readonly string[]): JobArgs {
  const [name, ...rest] = argv;
  if (!isCommand(name)) {throw new Error(USAGE);}
  const prepared = JOB_COMMANDS[name].prepare(rest);
  if ('refusal' in prepared) {throw new Error(`${name} ${prepared.refusal}\n${USAGE}`);}
  return { command: name, run: prepared.run };
}
