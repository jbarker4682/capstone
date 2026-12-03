import { SYSTEM_DB_MIGRATE_USER_ID } from 'platform-shared-iam-data';
import { createDatabase, DB_MIGRATOR_BASE, markTenantLive, type MarkedLive } from 'platform-shared-postgres';
import { APP_ID, migratorUrl, readAppVersion } from '../commands.ts';
import { requiredUrl } from '../config.ts';
import { noOptions, type CommandRun, type JobCommand } from '../job-command.ts';

/** The line `go-live` prints: when the tenant went live, by this run or an earlier one. */
export function liveMessage(tenant: string, { already, since }: MarkedLive): string {
  return already ? `${tenant} already live since ${since}` : `${tenant} marked live at ${since}`;
}

/**
 * Marks the tenant live (ADR 0095): writes its go-live record as its migrator, on the routine commands' base URL
 * (ADR 0098). From then on `dropTenant`, and so `recreate`, refuses it. A second run writes nothing and reports the
 * first.
 */
async function goLive({ config, secrets, traceId, logger, folder, print }: CommandRun): Promise<void> {
  const { tenant } = config;
  const appVersion = await readAppVersion(folder);
  const database = createDatabase({ url: migratorUrl(requiredUrl(config, 'databaseUrl'), tenant), password: await secrets.login(DB_MIGRATOR_BASE) });
  let marked: MarkedLive;
  try {
    marked = await markTenantLive(database, { userId: SYSTEM_DB_MIGRATE_USER_ID, appId: APP_ID, appVersion, traceId });
  } finally {
    await database.close();
  }
  // The record holds the run that wrote it; this line records this run, a repeat included
  logger.info('live', { tenant, already: marked.already, since: marked.since });
  print(liveMessage(tenant, marked));
}

export const goLiveCommand: JobCommand = { uses: 'databaseUrl', prepare: noOptions(goLive) };
