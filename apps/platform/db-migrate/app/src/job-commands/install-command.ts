import { migratorUrl } from '../commands.ts';
import { requiredUrl } from '../config.ts';
import { noOptions, type CommandRun, type JobCommand } from '../job-command.ts';
import { bootstrap } from './bootstrap-command.ts';
import { applyMigrations } from './migrate-command.ts';

/** Bootstraps the tenant as the admin, then applies its migrations as its migrator, whose URL the admin URL gives. */
export async function install(run: CommandRun): Promise<void> {
  await bootstrap(run);
  await applyMigrations(run, migratorUrl(requiredUrl(run.config, 'adminUrl'), run.config.tenant));
}

export const installCommand: JobCommand = { uses: 'adminUrl', prepare: noOptions(install) };
