import { userProfiles } from 'platform-shared-iam-data';
import { auditDomain } from 'platform-shared-iam-data/schema';
import type { Queryable } from 'platform-shared-postgres';
import type { AuditEvent } from 'runtime-agnostic-shared-data-contracts';
import * as schema from './schema/index.ts';

/**
 * fin's part of an audit trail for `{ recordId } | { userId } | { traceId }` (contracts/data-access.md "trail
 * reader"): its own change tables only; user names come from iam's profiles, as fin's lists show them. Run as
 * `audit_rdr_grp`, which reads every user's rows.
 */
export function auditFin(tx: Queryable, query: unknown): Promise<AuditEvent[]> {
  return auditDomain(tx, { tables: schema, profiles: userProfiles }, query);
}
