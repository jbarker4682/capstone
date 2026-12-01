import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describeDomain, type DomainDescriptor } from './helpers/index.ts';
import { iam } from './schema/domain.ts';
import * as schema from './schema/index.ts';

export { auditIam } from './audit-iam.ts';
export { auditDefaultMessages, auditMessageKeys } from './helpers/audit-messages.ts';
export { groupsOf, orchestrationsOf, orderDomains, type DomainDescriptor, type Orchestration } from './helpers/index.ts';
export { REQUIRED_EXTENSIONS } from './helpers/matcher.ts';
export { RequestContextError, withDataContext, type RequestContext } from './context.ts';
export {
  DEMO_AUDITOR_USER_ID,
  DEMO_CEO_USER_ID,
  DEMO_MANAGER_USER_ID,
  LOCAL_USER_ID,
  SYSTEM_AUDIT_USER_ID,
  SYSTEM_DB_MIGRATE_USER_ID,
} from './ids.ts';
export {
  CONTEXT_HEADER,
  CONTEXT_SECRET_SETTING,
  CONTEXT_WINDOW_MS,
  createReplayCache,
  InternalContextError,
  MIN_SECRET_BYTES,
  readContextSecret,
  SIGNATURE_HEADER,
  signInternalContext,
  verifyInternalContext,
  type InternalContextHeaders,
  type InternalContextReason,
  type ReplayCache,
  type SignedRequest,
} from './internal-context.ts';
export {
  datasetPlanOf,
  isRecordTable,
  type DatasetColumn,
  type DatasetPlan,
  type ValueReference,
  type WritableColumn,
} from './operations/datasets.ts';
export { NotFoundError, QueryRefusedError, type RefusalReason } from './operations/errors.ts';
export { failureFields, type FailureFields } from './operations/failure-fields.ts';
export { insertRow } from './operations/insert-row.ts';
export { addRecord, checkedValues, softDeleteRecord, updateRecord, type RecordValues } from './operations/record-commands.ts';
export { UnknownActionError, withUnitOfWork, type UnitOfWorkOperation } from './unit-of-work.ts';
export { asText, rawRow, rowFields, toRow, wireValue, type DatasetRow, type RawRow } from './operations/row-by-key.ts';
export { decodeRowRef, encodeRowRef } from './operations/row-ref.ts';
export {
  appChanges,
  apps,
  roleChanges,
  roles,
  titleChanges,
  titles,
  userChanges,
  userProfileChanges,
  userProfiles,
  users,
} from './schema/index.ts';
export { CONTEXT_READS, LOGIN_READS, USER_NAME_READS } from './schema/reads.ts';
export { ROLE_KEY_RULE, type RoleKey } from './schema/roles.ts';
export { LOGIN_RULE } from './schema/users.ts';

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
