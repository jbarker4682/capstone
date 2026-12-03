import { droppedMessage, runDrop } from '../commands.ts';
import { requiredUrl } from '../config.ts';
import { noOptions, type CommandRun, type JobCommand } from '../job-command.ts';
import { install } from './install-command.ts';

/**
 * Drops the tenant's database and its logins as the admin, then installs it afresh (#254). `dropTenant` refuses a
 * live tenant, so a live tenant's data is never destroyed (ADR 0095).
 */
async function recreate(run: CommandRun): Promise<void> {
  const { config, secrets, logger, print } = run;
  const dropped = await runDrop({ adminUrl: requiredUrl(config, 'adminUrl'), tenant: config.tenant, secrets });
  // The drop's own record: the database is gone, so no row can hold it (#254)
  logger.info('dropped', { tenant: config.tenant, ...dropped });
  print(droppedMessage(config.tenant, dropped));
  await install(run);
}

export const recreateCommand: JobCommand = { uses: 'adminUrl', prepare: noOptions(recreate) };
