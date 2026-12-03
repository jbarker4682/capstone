import type { UrlKey } from './config.ts';
import type { JobCommand } from './job-command.ts';
import { bootstrapCommand } from './job-commands/bootstrap-command.ts';
import { dropUndeclaredGroupsCommand } from './job-commands/drop-undeclared-groups-command.ts';
import { goLiveCommand } from './job-commands/go-live-command.ts';
import { installCommand } from './job-commands/install-command.ts';
import { migrateCommand } from './job-commands/migrate-command.ts';
import { recreateCommand } from './job-commands/recreate-command.ts';
import { resetCommand } from './job-commands/reset-command.ts';
import { seedCommand } from './job-commands/seed-command.ts';

/**
 * The migration job's commands by name: its option registry (ADR 0081, ADR 0095), and the only list of them. The
 * usage line, the Lambda's event check and the job's dispatch all read it; the order is the usage line's.
 */
export const JOB_COMMANDS = {
  bootstrap: bootstrapCommand,
  migrate: migrateCommand,
  install: installCommand,
  seed: seedCommand,
  reset: resetCommand,
  recreate: recreateCommand,
  'go-live': goLiveCommand,
  'drop-undeclared-groups': dropUndeclaredGroupsCommand,
} satisfies Record<string, JobCommand>;

/** A command name: a key of the registry. */
export type Command = keyof typeof JOB_COMMANDS;

export function isCommand(value: unknown): value is Command {
  return typeof value === 'string' && Object.hasOwn(JOB_COMMANDS, value);
}

/** Every command name, in the registry's order. */
export const COMMANDS: readonly Command[] = Object.keys(JOB_COMMANDS).filter(isCommand);

/** The commands that read `uses`, in the registry's order: what one Lambda function runs (ADR 0098). */
export function commandsUsing(uses: UrlKey): readonly Command[] {
  return COMMANDS.filter((command) => JOB_COMMANDS[command].uses === uses);
}
