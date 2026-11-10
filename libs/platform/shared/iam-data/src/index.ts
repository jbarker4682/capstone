import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describeDomain, type DomainDescriptor } from './helpers/index.ts';
import { iam } from './schema/domain.ts';
import * as schema from './schema/index.ts';

export { auditIam } from './audit-iam.ts';
export { groupsOf, orderDomains, type DomainDescriptor } from './helpers/index.ts';
export { REQUIRED_EXTENSIONS } from './helpers/matcher.ts';
export { RequestContextError, withDataContext, type RequestContext } from './context.ts';
export { LOCAL_USER_ID, SYSTEM_AUDIT_USER_ID, SYSTEM_DB_MIGRATE_USER_ID } from './ids.ts';
export { appChanges, apps, userChanges, userProfileChanges, userProfiles, users } from './schema/index.ts';

/**
 * Schema-derived descriptor for `iam` (name, `dependsOn`, source migrations folder, granted group roles, user-data
 * tables, and matched columns). Built with path functions, not `new URL(…, import.meta.url)`, which bundlers treat
 * as an asset.
 */
export const iamDomain: DomainDescriptor = describeDomain(
  iam,
  join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations'),
  schema,
);
