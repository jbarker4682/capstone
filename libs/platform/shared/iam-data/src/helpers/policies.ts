import { sql } from 'drizzle-orm';
import { pgPolicy, pgRole, type PgPolicy } from 'drizzle-orm/pg-core';
import { AUDIT_READER, DB_MIGRATOR_GROUP } from 'platform-shared-postgres';
import { hasSelect, readsOnly, rolesWhere, type Grants, type Privilege } from './grants.ts';

/** Rows whose row owner is the acting user; the login spec's sharing widens only this condition (contracts/roles.md). */
export const ACCESSIBLE = "owner_user_id = current_setting('ctx.user_id')::uuid";

function policy(
  name: string,
  command: 'select' | 'insert' | 'update',
  roles: string[],
  condition: { using?: string; withCheck?: string },
): PgPolicy[] {
  if (roles.length === 0) {return [];}
  return [
    pgPolicy(name, {
      as: 'permissive',
      for: command,
      to: roles.map((role) => pgRole(role).existing()),
      ...(condition.using === undefined ? {} : { using: sql.raw(condition.using) }),
      ...(condition.withCheck === undefined ? {} : { withCheck: sql.raw(condition.withCheck) }),
    }),
  ];
}

const softDeletes = (privileges: readonly Privilege[]) => privileges.includes('soft-delete');
const updates = (privileges: readonly Privilege[]) => privileges.includes('update') || softDeletes(privileges);

/** Roles other than `audit_rdr_grp` whose privileges pass `test`: the ones owner policies go to. */
function owned(grants: Grants, test: (privileges: readonly Privilege[]) => boolean): string[] {
  return rolesWhere(grants, (privileges, role) => role !== AUDIT_READER && test(privileges));
}

/**
 * The row-level security policies of a user-data table, generated from its grants (contracts/roles.md). Owner
 * policies never go to `audit_rdr_grp`, which reads every user's rows instead (critique R7-C9). A writer's read policy
 * keeps soft-deleted rows: PostgreSQL checks an UPDATE's new row against SELECT policies, so hiding them would refuse
 * every soft delete; the library filters them for the writer (critique R3-C3).
 */
export function ownerPolicies(grants: Grants, softDelete: boolean): PgPolicy[] {
  const nonDeleted = softDelete ? `${ACCESSIBLE} AND deleted_at IS NULL` : ACCESSIBLE;
  const auditors = rolesWhere(grants, (privileges, role) => role === AUDIT_READER && hasSelect(privileges));
  return [
    ...policy('read_accessible_non_deleted', 'select', owned(grants, (p) => hasSelect(p) && !softDeletes(p)), { using: nonDeleted }),
    ...policy('read_accessible_all', 'select', owned(grants, softDeletes), { using: ACCESSIBLE }),
    ...policy('insert_own', 'insert', owned(grants, (p) => p.includes('insert')), { withCheck: ACCESSIBLE }),
    ...policy('update_accessible', 'update', owned(grants, updates), { using: ACCESSIBLE, withCheck: ACCESSIBLE }),
    ...policy('audit_read_every_user', 'select', auditors, { using: 'true' }),
  ];
}

/** Roles that read a user-data record table and do nothing else, which read their own records' changes. */
export function changeReaders(grants: Grants): string[] {
  return owned(grants, readsOnly);
}

/**
 * The policies of a user-data record's change table: `audit_rdr_grp` reads every user's changes, the migrator, whose
 * SECURITY DEFINER trigger writes them, inserts only changes to rows the acting user may access, and roles that only
 * read the record table read the changes to the acting user's records, for the auditable views (contracts/roles.md).
 */
export function changePolicies(grants: Grants): PgPolicy[] {
  return [
    ...policy('audit_read_every_user', 'select', [AUDIT_READER], { using: 'true' }),
    ...policy('history_insert', 'insert', [DB_MIGRATOR_GROUP], { withCheck: ACCESSIBLE }),
    ...policy('read_accessible_changes', 'select', changeReaders(grants), { using: ACCESSIBLE }),
  ];
}
