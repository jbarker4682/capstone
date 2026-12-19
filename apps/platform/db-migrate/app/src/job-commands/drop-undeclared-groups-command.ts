import { dropUndeclaredGroupRoles } from 'platform-shared-postgres';
import { TENANT_GROUPS, TENANT_ORCHESTRATIONS } from '../commands.ts';
import { requiredUrl } from '../config.ts';
import { noOptions, type CommandRun, type JobCommand } from '../job-command.ts';

/** The line `drop-undeclared-groups` prints. */
export function droppedGroupsMessage(roles: readonly string[]): string {
  if (roles.length === 0) {return 'no undeclared group roles to drop';}
  return `dropped ${roles.length} undeclared group roles: ${roles.join(', ')}`;
}

/**
 * Drops the server's group roles no registered domain or orchestrator declares, such as the names before ADR 0070's
 * `_grp` rename (#256). Server-wide: the tenant the event names is not read.
 */
async function dropUndeclaredGroups({ config, secrets, logger, print }: CommandRun): Promise<void> {
  const declared = [...TENANT_GROUPS, ...TENANT_ORCHESTRATIONS.map(({ group }) => group)];
  const roles = await dropUndeclaredGroupRoles({ url: requiredUrl(config, 'adminUrl'), password: await secrets.admin() }, declared);
  // The drop's own record, as recreate's: the roles are gone, so no row can hold it
  logger.info('dropped_groups', { roles });
  print(droppedGroupsMessage(roles));
}

export const dropUndeclaredGroupsCommand: JobCommand = { uses: 'adminUrl', prepare: noOptions(dropUndeclaredGroups) };
