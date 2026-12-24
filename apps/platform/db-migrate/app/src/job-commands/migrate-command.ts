import { join } from 'node:path';
import { migratorUrl, readAppVersion, runMigrate } from '../commands.ts';
import { requiredUrl } from '../config.ts';
import { noOptions, type CommandRun, type JobCommand } from '../job-command.ts';

/** Applies every domain's pending migrations as the migrator at `url`; prints each file applied, or `nothing to apply`. */
export async function applyMigrations({ config, secrets, traceId, logger, folder, print }: CommandRun, url: string): Promise<void> {
  const appVersion = await readAppVersion(folder);
  logger.info('migrating', { tenant: config.tenant, appVersion });
  const applied = await runMigrate({ migratorUrl: url, secrets, migrationsDir: join(folder, 'migrations'), appVersion, traceId });
  for (const file of applied) {print(file);}
  if (applied.length === 0) {print('nothing to apply');}
}

// The tenant's migrator on the base URL, so the tenant given always picks the database and the login
export const migrateCommand: JobCommand = {
  uses: 'databaseUrl',
  prepare: noOptions((run) => applyMigrations(run, migratorUrl(requiredUrl(run.config, 'databaseUrl'), run.config.tenant))),
};
