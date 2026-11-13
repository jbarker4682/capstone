import type { DatabaseConfig } from './config.ts';
import { createDatabase, type Database, type Queryable } from './database.ts';
import { DatabaseQueryError } from './errors.ts';
import { DB_MIGRATOR_GROUP } from './migrate.ts';
import { quoteIdent, quoteLiteral } from './quote.ts';
import { compiledStatement, sql, type SqlStatement } from './sql.ts';

export interface BootstrapOptions {
  /** Becomes the database name and the login prefix. */
  readonly tenant: string;
  /** Group roles the tenant gets a login for, e.g. `['fin_reader', 'fin_writer', 'audit_reader']`. */
  readonly groups: readonly string[];
  /** Login suffix → password: `migrator` and one entry per group. Read from the secrets layout, never from code. */
  readonly logins: Readonly<Record<string, string>>;
}

const TENANT = /^[a-z][a-z0-9_]{1,30}$/;
const GROUP = /^[a-z][a-z0-9_]*$/;
// PostgreSQL silently truncates longer names (NAMEDATALEN - 1)
const MAX_NAME_LENGTH = 63;
/** Serializes creating the server-wide group roles; the value is arbitrary but must never change. */
const ROLE_LOCK_KEY = 2_011_044;
const MIGRATOR = 'migrator';

interface Login {
  readonly name: string;
  readonly group: string;
  readonly password: string;
}

/** What a tenant name must be: also a database name and every login's prefix, so callers check it before any file or SQL. */
export const TENANT_NAME_RULE = 'lowercase, ^[a-z][a-z0-9_]{1,30}$, not starting with pg_';

/**
 * Whether `name` can be a tenant. PostgreSQL reserves role names starting with pg_, so such a tenant's logins could
 * never be created.
 */
export function isTenantName(name: string): boolean {
  return TENANT.test(name) && !name.startsWith('pg_');
}

function checkOptions(options: BootstrapOptions): Login[] {
  if (!isTenantName(options.tenant)) throw new TypeError(`tenant must be ${TENANT_NAME_RULE}`);
  for (const group of options.groups) {
    if (!GROUP.test(group) || group === MIGRATOR) throw new TypeError(`group ${group} must match ^[a-z][a-z0-9_]*$`);
  }
  const suffixes = [MIGRATOR, ...options.groups];
  const given = Object.keys(options.logins);
  if (given.length !== suffixes.length || suffixes.some((suffix) => !given.includes(suffix))) {
    throw new TypeError(`logins must hold exactly ${suffixes.join(', ')}`);
  }
  return suffixes.map((suffix) => {
    const name = `${options.tenant}_${suffix}`;
    if (name.length > MAX_NAME_LENGTH) throw new TypeError(`login ${name} is longer than ${MAX_NAME_LENGTH} characters`);
    const password = options.logins[suffix] ?? '';
    if (password === '' || password.includes('\0')) {
      throw new TypeError(`the password for ${name} must be non-empty and hold no NUL character`);
    }
    return { name, group: suffix === MIGRATOR ? DB_MIGRATOR_GROUP : suffix, password };
  });
}

/** DDL built from names already checked above and quoted here; never caller text. */
function ddl(text: string): SqlStatement {
  return compiledStatement(text, []);
}

async function exists(db: Queryable, statement: SqlStatement): Promise<boolean> {
  return (await db.execute(statement)) > 0;
}

async function createGroups(admin: Database, groups: readonly string[]): Promise<boolean> {
  return admin.transaction(async (tx) => {
    // Two tenants bootstrapping at once would otherwise both try to create the same server-wide role
    await tx.execute(sql`SELECT pg_advisory_xact_lock(${ROLE_LOCK_KEY})`);
    let created = false;
    for (const group of [DB_MIGRATOR_GROUP, ...groups]) {
      if (await exists(tx, sql`SELECT 1 FROM pg_roles WHERE rolname = ${group}`)) continue;
      await tx.execute(ddl(`CREATE ROLE ${quoteIdent(group)} NOLOGIN`));
      created = true;
    }
    return created;
  });
}

async function createDatabaseFor(admin: Database, tenant: string): Promise<boolean> {
  const created = !(await exists(admin, sql`SELECT 1 FROM pg_database WHERE datname = ${tenant}`));
  // PostgreSQL refuses CREATE DATABASE inside a transaction; the pool runs it on its own
  if (created) await admin.execute(ddl(`CREATE DATABASE ${quoteIdent(tenant)}`));
  await admin.execute(ddl(`REVOKE CONNECT, TEMPORARY ON DATABASE ${quoteIdent(tenant)} FROM PUBLIC`));
  return created;
}

// The password is a literal in the statement text (CREATE ROLE takes no parameters). Statement logging is turned
// off for this transaction where the admin may do so, and a failure keeps only its code: the server's message and
// the statement never leave this function (critique R4-C16).
async function createLogin(admin: Database, login: Login): Promise<boolean> {
  if (await exists(admin, sql`SELECT 1 FROM pg_roles WHERE rolname = ${login.name}`)) return false;
  try {
    await admin.transaction(async (tx) => {
      await tx.execute(sql`SET LOCAL standard_conforming_strings = on`);
      if (await exists(tx, sql`SELECT 1 WHERE has_parameter_privilege('log_statement', 'SET')`)) {
        await tx.execute(sql`SET LOCAL log_statement = 'none'`);
      }
      await tx.execute(
        ddl(
          `CREATE ROLE ${quoteIdent(login.name)} LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS ` +
            `IN ROLE ${quoteIdent(login.group)} PASSWORD ${quoteLiteral(login.password)}`,
        ),
      );
    });
  } catch (error) {
    const reason = error instanceof DatabaseQueryError && error.code !== undefined ? { code: error.code } : {};
    throw new DatabaseQueryError(`creating login ${login.name} failed`, '', reason);
  }
  return true;
}

async function prepareTenantDatabase(tenantDb: Database, tenant: string, migrator: string): Promise<boolean> {
  return tenantDb.transaction(async (tx) => {
    await tx.execute(sql`REVOKE CREATE ON SCHEMA public FROM PUBLIC`);
    // CREATE SCHEMA ... AUTHORIZATION needs the caller to be able to SET ROLE to the owner (PostgreSQL 16+). An
    // RDS admin (rds_superuser: CREATEROLE, createrole_self_grant '') holds only ADMIN on the roles it creates, so it
    // grants itself SET; INHERIT FALSE keeps the migrator's privileges out of its own sessions (spec 013 FR-014).
    // On every run, so an interrupted run resumes; a repeat grant is a notice, not an error.
    await tx.execute(ddl(`GRANT ${quoteIdent(migrator)} TO CURRENT_USER WITH INHERIT FALSE, SET TRUE`));
    const created = !(await exists(tx, sql`SELECT 1 FROM pg_namespace WHERE nspname = 'sys'`));
    if (created) await tx.execute(ddl(`CREATE SCHEMA sys AUTHORIZATION ${quoteIdent(migrator)}`));
    // So the migrator's migrations can create each domain's schema
    await tx.execute(ddl(`GRANT CREATE ON DATABASE ${quoteIdent(tenant)} TO ${quoteIdent(migrator)}`));
    return created;
  });
}

/**
 * The admin URL pointed at the tenant's database. Everything else is kept, including query parameters such as
 * `sslmode` and `sslrootcert`, which pg reads from the URL (spec 013 phase 2 plan P4).
 */
export function tenantDatabaseUrl(adminUrl: string, tenant: string): string {
  const url = new URL(adminUrl);
  url.pathname = `/${tenant}`;
  return url.href;
}

/**
 * Creates a tenant's database, logins, and `sys` schema with an admin login (spec 011 FR-044, contracts/roles.md
 * "Bootstrap"). Each step is skipped when already done, so a second run changes nothing and an interrupted one
 * resumes; an existing login keeps its password. `created` is true when this run changed anything.
 */
export async function bootstrapTenant(admin: DatabaseConfig, options: BootstrapOptions): Promise<{ created: boolean }> {
  const logins = checkOptions(options);
  const { tenant } = options;
  const adminDb = createDatabase({ ...admin, maxConnections: 1 });
  try {
    let created = await createGroups(adminDb, options.groups);
    created = (await createDatabaseFor(adminDb, tenant)) || created;
    for (const login of logins) {
      created = (await createLogin(adminDb, login)) || created;
      // Only the tenant's own logins may connect; group roles never get CONNECT (critique R5-C15)
      await adminDb.execute(ddl(`GRANT CONNECT ON DATABASE ${quoteIdent(tenant)} TO ${quoteIdent(login.name)}`));
    }
    const tenantDb = createDatabase({ ...admin, url: tenantDatabaseUrl(admin.url, tenant), maxConnections: 1 });
    try {
      created = (await prepareTenantDatabase(tenantDb, tenant, `${tenant}_${MIGRATOR}`)) || created;
    } finally {
      await tenantDb.close();
    }
    return { created };
  } finally {
    await adminDb.close();
  }
}
