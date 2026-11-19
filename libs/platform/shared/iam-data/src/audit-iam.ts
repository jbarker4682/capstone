import type { Queryable } from 'platform-shared-postgres';
import type { AuditEvent } from 'runtime-agnostic-shared-data-contracts';
import { auditDomain } from './helpers/audit-domain.ts';
import * as schema from './schema/index.ts';

/**
 * iam's part of an audit trail for `{ recordId } | { userId } | { traceId }` (contracts/data-access.md "trail
 * reader"): its own change tables only. Run as `audit_rdr_grp`, which reads every user's rows.
 */
export function auditIam(tx: Queryable, query: unknown): Promise<AuditEvent[]> {
  return auditDomain(tx, { tables: schema, profiles: schema.userProfiles }, query);
}
