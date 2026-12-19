import type { DatabaseConfig } from './config.ts';
import { createDatabase } from './database.ts';
import { DatabaseQueryError } from './errors.ts';
import { AUDIT_READER, DB_MIGRATOR_GROUP } from './migrate.ts';
import { quoteIdent } from './quote.ts';
import { compiledStatement, sql } from './sql.ts';

interface Candidate {
  readonly name: string;
  /** A member other than the admin, whose own ADMIN OPTION row every role it created holds. */
  readonly hasMembers: boolean;
  readonly isMember: boolean;
}

function parseCandidate(row: unknown): Candidate {
  if (
    typeof row === 'object' &&
    row !== null &&
    'rolname' in row &&
    typeof row.rolname === 'string' &&
    'has_members' in row &&
    typeof row.has_members === 'boolean' &&
    'is_member' in row &&
    typeof row.is_member === 'boolean'
  ) {
    return { name: row.rolname, hasMembers: row.has_members, isMember: row.is_member };
  }
  throw new TypeError('pg_roles row has an unexpected shape');
}

/**
 * Drops the group roles nothing declares (#256): every plain NOLOGIN role the admin holds ADMIN OPTION on, by its own
 * row in pg_auth_members, that is neither in `declared` nor one of the platform groups. A CREATEROLE admin holds that
 * option on each role it created (PostgreSQL 16 and later), so RDS's master user reaches the roles our tooling made
 * there, and a superuser, which holds no such rows, reaches none. Refuses, dropping none, while any of them has a
 * member or is a member; PostgreSQL refuses one that still holds a right in any database (2BP01). All or none, in
 * name order; returns the names dropped, so a second run returns none.
 */
export async function dropUndeclaredGroupRoles(admin: DatabaseConfig, declared: readonly string[]): Promise<string[]> {
  const kept = [...new Set([...declared, DB_MIGRATOR_GROUP, AUDIT_READER])];
  const adminDb = createDatabase({ ...admin, maxConnections: 1 });
  try {
    return await adminDb.transaction(async (tx) => {
      // PostgreSQL reserves pg_ for its own roles, and Amazon RDS manages the rds roles: neither is ever ours
      const candidates = await tx.query(
        sql`SELECT r.rolname,
              EXISTS (SELECT 1 FROM pg_auth_members m JOIN pg_roles u ON u.oid = m.member
                      WHERE m.roleid = r.oid AND u.rolname <> current_user) AS has_members,
              EXISTS (SELECT 1 FROM pg_auth_members m WHERE m.member = r.oid) AS is_member
            FROM pg_roles r
            WHERE NOT r.rolcanlogin AND NOT r.rolsuper AND NOT r.rolcreatedb AND NOT r.rolcreaterole
              AND NOT r.rolreplication AND NOT r.rolbypassrls
              AND NOT starts_with(r.rolname, 'pg_') AND NOT starts_with(r.rolname, 'rds')
              AND r.rolname <> ALL(${kept}::text[])
              AND EXISTS (SELECT 1 FROM pg_auth_members a JOIN pg_roles me ON me.oid = a.member
                          WHERE a.roleid = r.oid AND me.rolname = current_user AND a.admin_option)
            ORDER BY r.rolname COLLATE "C"`,
        parseCandidate,
      );
      const inUse = candidates.find(({ hasMembers, isMember }) => hasMembers || isMember);
      if (inUse !== undefined) {throw new Error(`undeclared group role ${inUse.name} is refused: it still has role memberships`);}
      for (const { name } of candidates) {
        try {
          // A name read from the catalog, quoted here
          await tx.execute(compiledStatement(`DROP ROLE ${quoteIdent(name)}`, []));
        } catch (error) {
          const reason = error instanceof DatabaseQueryError && error.code !== undefined ? { code: error.code } : {};
          throw new DatabaseQueryError(`dropping group role ${name} failed`, '', reason);
        }
      }
      return candidates.map(({ name }) => name);
    });
  } finally {
    await adminDb.close();
  }
}
