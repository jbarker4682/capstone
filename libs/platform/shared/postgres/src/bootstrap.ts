import type { DatabaseConfig } from './config.ts';
import { createDatabase, type Database, type Queryable } from './database.ts';
import { DatabaseQueryError } from './errors.ts';
import { readGoLive, type GoLive } from './mark-tenant-live.ts';
import { AUDIT_READER, DB_MIGRATOR_GROUP } from './migrate.ts';
import { quoteIdent, quoteLiteral } from './quote.ts';
import { DB_MIGRATOR_BASE, groupName, isTenantName, loginBases, loginName, TENANT_NAME_RULE } from './role-names.ts';
import { scramSha256Verifier } from './scram-sha256-verifier.ts';
import { compiledStatement, sql, type SqlStatement } from './sql.ts';

/** An orchestrator a tenant gets (ADR 0070), as platform-shared-iam-data's `orchestrationsOf` gives it. */
export interface OrchestratorRoles {
  /** `chat_fin_orc`: its group is `<base>_grp`, and the tenant's login for it `<tenant>_<base>_lgn`. */
  readonly base: string;
  /** The groups it may switch to, each one of the tenant's `groups`. */
  readonly members: readonly string[];
}

export interface BootstrapOptions {
  /** Becomes the database name and the login prefix. */
  readonly tenant: string;
  /** Group roles the tenant gets a login for, e.g. `['fin_rdr_grp', 'fin_wrtr_grp', 'audit_rdr_grp']` (ADR 0070). */
  readonly groups: readonly string[];
  /** Orchestrators the tenant gets a login for; none when left out. */
  readonly orchestrations?: readonly OrchestratorRoles[];
  /**
   * Login base → password: the migrator's, one per group, and one per orchestrator (`loginBases`). Read from the
   * secrets layout, never from code.
   */
  readonly logins: Readonly<Record<string, string>>;
}

// A role that exists, or that another transaction created while this one waited on the role-name index (#231)
const ROLE_EXISTS = new Set(['42710', '23505']);

// Space to tilde: the characters SASLprep leaves unchanged in PostgreSQL and in pg alike, so the verifier this library
// computes is the one both would (#146). Every password source is within it (Secrets Manager's alphanumeric values,
// the local seed's hex, the tests' base64url).
const PRINTABLE_ASCII = /^[\x20-\x7E]+$/;

/**
 * How a login holds its group and how its sessions start (ADR 0070). A service login starts as its group, so the
 * group is what every write records. The migrator stays itself, so the objects its migrations create are owned by its
 * login. An orchestrator inherits nothing and starts as itself, so it has no rights until it switches to a member.
 */
type LoginKind = 'migrator' | 'service' | 'orchestrator';

interface Login {
  readonly name: string;
  readonly group: string;
  readonly password: string;
  readonly kind: LoginKind;
}

interface Orchestrator {
  readonly group: string;
  readonly members: readonly string[];
}

function checkOrchestrations(options: BootstrapOptions): Orchestrator[] {
  return (options.orchestrations ?? []).map(({ base, members }) => {
    const group = groupName(base);
    if (members.length === 0) {throw new TypeError(`orchestrator ${group} needs at least one member`);}
    // So every member is a group name loginBases has checked
    const outside = members.find((member) => !options.groups.includes(member));
    if (outside !== undefined) {throw new TypeError(`orchestrator ${group}: ${outside} is not one of the tenant's groups`);}
    return { group, members: [...new Set(members)] };
  });
}

function checkOptions(options: BootstrapOptions): { logins: Login[]; orchestrators: Orchestrator[] } {
  if (!isTenantName(options.tenant)) {throw new TypeError(`tenant must be ${TENANT_NAME_RULE}`);}
  const orchestrators = checkOrchestrations(options);
  const orchestratorGroups = new Set(orchestrators.map(({ group }) => group));
  const bases = loginBases([...options.groups, ...orchestratorGroups]);
  const given = Object.keys(options.logins);
  if (given.length !== bases.length || bases.some((base) => !given.includes(base))) {
    throw new TypeError(`logins must hold exactly ${bases.join(', ')}`);
  }
  const logins = bases.map((base): Login => {
    const name = loginName(options.tenant, base);
    const password = options.logins[base] ?? '';
    if (!PRINTABLE_ASCII.test(password)) {
      throw new TypeError(`the password for ${name} must be one or more printable ASCII characters`);
    }
    const group = groupName(base);
    const kind: LoginKind = base === DB_MIGRATOR_BASE ? 'migrator' : orchestratorGroups.has(group) ? 'orchestrator' : 'service';
    return { name, group, password, kind };
  });
  return { logins, orchestrators };
}

/** DDL built from names already checked above and quoted here; never caller text. */
function ddl(text: string): SqlStatement {
  return compiledStatement(text, []);
}

async function exists(db: Queryable, statement: SqlStatement): Promise<boolean> {
  return (await db.execute(statement)) > 0;
}

/**
 * Creates each missing group role. Roles are server-wide, and another transaction, in any database, may be creating
 * the same one: its role is invisible here until it commits, and an advisory lock would not stop it, being per
 * database. So each create runs in a savepoint, and a role another transaction creates meanwhile counts as existing.
 * In name order, so concurrent callers take the role names in one order and never deadlock. True when this call
 * created one.
 */
export async function createGroupRoles(tx: Queryable, groups: Iterable<string>): Promise<boolean> {
  let created = false;
  for (const group of [...new Set(groups)].sort()) {
    if (await exists(tx, sql`SELECT 1 FROM pg_roles WHERE rolname = ${group}`)) {continue;}
    await tx.execute(sql`SAVEPOINT create_group`);
    try {
      await tx.execute(ddl(`CREATE ROLE ${quoteIdent(group)} NOLOGIN`));
      created = true;
    } catch (error) {
      if (!(error instanceof DatabaseQueryError) || !ROLE_EXISTS.has(error.code ?? '')) {throw error;}
      await tx.execute(sql`ROLLBACK TO SAVEPOINT create_group`);
    }
    await tx.execute(sql`RELEASE SAVEPOINT create_group`);
  }
  return created;
}

/** `WITH INHERIT FALSE, SET TRUE`: the member has the role's rights only after `SET ROLE` to it (ADR 0070). */
const SWITCH_ONLY = 'WITH INHERIT FALSE, SET TRUE';

// Whether `member` already holds `role` the switch-only way, from any grantor
async function holdsSwitchOnly(db: Queryable, role: string, member: string): Promise<boolean> {
  return exists(
    db,
    sql`SELECT 1 FROM pg_auth_members m JOIN pg_roles r ON r.oid = m.roleid JOIN pg_roles g ON g.oid = m.member
        WHERE r.rolname = ${role} AND g.rolname = ${member} AND m.set_option AND NOT m.inherit_option`,
  );
}

const byName = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Grants each orchestrator group its members, switch-only: `SET ROLE` to a group needs `SET` on every membership of
 * the chain from the login. In name order of the member granted, so concurrent callers lock the roles in one order.
 * No savepoint, unlike `createGroupRoles`: `GRANT` locks the role it grants, rereads the catalog after the wait, and
 * a membership that already exists with the same options is a NOTICE (PostgreSQL 17 `user.c` `AddRoleMems`). True
 * when this call granted one.
 */
async function grantMembers(tx: Queryable, orchestrators: readonly Orchestrator[]): Promise<boolean> {
  const grants = orchestrators
    .flatMap(({ group, members }) => members.map((member) => ({ role: member, member: group })))
    .sort((a, b) => byName(a.role, b.role) || byName(a.member, b.member));
  let granted = false;
  for (const { role, member } of grants) {
    if (await holdsSwitchOnly(tx, role, member)) {continue;}
    await tx.execute(ddl(`GRANT ${quoteIdent(role)} TO ${quoteIdent(member)} ${SWITCH_ONLY}`));
    granted = true;
  }
  return granted;
}

async function createGroups(admin: Database, groups: readonly string[], orchestrators: readonly Orchestrator[]): Promise<boolean> {
  return admin.transaction(async (tx) => {
    // migrate() grants the audit group its sys reads, so every tenant has it, whether or not it gets a login for it
    const created = await createGroupRoles(tx, [DB_MIGRATOR_GROUP, AUDIT_READER, ...groups, ...orchestrators.map(({ group }) => group)]);
    return (await grantMembers(tx, orchestrators)) || created;
  });
}

async function createDatabaseFor(admin: Database, tenant: string): Promise<boolean> {
  const created = !(await exists(admin, sql`SELECT 1 FROM pg_database WHERE datname = ${tenant}`));
  // PostgreSQL refuses CREATE DATABASE inside a transaction; the pool runs it on its own
  if (created) {await admin.execute(ddl(`CREATE DATABASE ${quoteIdent(tenant)}`));}
  await admin.execute(ddl(`REVOKE CONNECT, TEMPORARY ON DATABASE ${quoteIdent(tenant)} FROM PUBLIC`));
  return created;
}

// CREATE ROLE takes no parameters, so the password goes in the statement text: as its SCRAM-SHA-256 verifier, which
// PostgreSQL stores as given, so the password itself never reaches the server (#146). A verifier still lets someone
// test guesses offline, so statement logging stays off for this transaction where the admin may turn it off, and a
// failure keeps only its code: the server's message and the statement never leave this function (critique R4-C16).
async function createLogin(admin: Database, login: Login): Promise<boolean> {
  if (await exists(admin, sql`SELECT 1 FROM pg_roles WHERE rolname = ${login.name}`)) {return false;}
  const verifier = await scramSha256Verifier(login.password);
  try {
    await admin.transaction(async (tx) => {
      await tx.execute(sql`SET LOCAL standard_conforming_strings = on`);
      if (await exists(tx, sql`SELECT 1 WHERE has_parameter_privilege('log_statement', 'SET')`)) {
        await tx.execute(sql`SET LOCAL log_statement = 'none'`);
      }
      // An orchestrator holds its group switch-only, granted in this transaction so a rerun never finds the login
      // without it; every other login holds its group with the defaults (INHERIT and SET)
      const membership = login.kind === 'orchestrator' ? '' : `IN ROLE ${quoteIdent(login.group)} `;
      await tx.execute(
        ddl(
          `CREATE ROLE ${quoteIdent(login.name)} LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS ` +
            `${membership}PASSWORD ${quoteLiteral(verifier)}`,
        ),
      );
      if (login.kind === 'orchestrator') {
        await tx.execute(ddl(`GRANT ${quoteIdent(login.group)} TO ${quoteIdent(login.name)} ${SWITCH_ONLY}`));
      }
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
    if (created) {await tx.execute(ddl(`CREATE SCHEMA sys AUTHORIZATION ${quoteIdent(migrator)}`));}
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
 * "Bootstrap"), and each orchestrator's group, memberships and login (ADR 0070). Each step is skipped when already
 * done, so a second run changes nothing and an interrupted one resumes; an existing login keeps its password.
 * `created` is true when this run changed anything.
 */
export async function bootstrapTenant(admin: DatabaseConfig, options: BootstrapOptions): Promise<{ created: boolean }> {
  const { logins, orchestrators } = checkOptions(options);
  const { tenant } = options;
  const adminDb = createDatabase({ ...admin, maxConnections: 1 });
  try {
    let created = await createGroups(adminDb, options.groups, orchestrators);
    created = (await createDatabaseFor(adminDb, tenant)) || created;
    for (const login of logins) {
      created = (await createLogin(adminDb, login)) || created;
      // Only the tenant's own logins may connect; group roles never get CONNECT (critique R5-C15)
      await adminDb.execute(ddl(`GRANT CONNECT ON DATABASE ${quoteIdent(tenant)} TO ${quoteIdent(login.name)}`));
      // Every session of a service login starts as its group, so current_user and current_setting('role') name the
      // group on every write, pooled or not (ADR 0070). Repeating it on a rerun changes nothing
      if (login.kind === 'service') {
        await adminDb.execute(
          ddl(`ALTER ROLE ${quoteIdent(login.name)} IN DATABASE ${quoteIdent(tenant)} SET role = ${quoteLiteral(login.group)}`),
        );
      }
    }
    const tenantDb = createDatabase({ ...admin, url: tenantDatabaseUrl(admin.url, tenant), maxConnections: 1 });
    try {
      created = (await prepareTenantDatabase(tenantDb, tenant, loginName(tenant, DB_MIGRATOR_BASE))) || created;
    } finally {
      await tenantDb.close();
    }
    return { created };
  } finally {
    await adminDb.close();
  }
}

function parseRoleName(row: unknown): string {
  if (typeof row === 'object' && row !== null && 'rolname' in row && typeof row.rolname === 'string') {return row.rolname;}
  throw new TypeError('pg_roles row has an unexpected shape');
}

/**
 * The roles granted CONNECT on the tenant's database, other than its owner: the tenant's logins, whatever scheme named
 * them, since bootstrap grants CONNECT to the tenant's own logins only. A `name` sorts in "C" order.
 */
async function connectGrantees(db: Queryable, tenant: string): Promise<string[]> {
  return db.query(
    sql`SELECT DISTINCT r.rolname FROM pg_database d CROSS JOIN LATERAL aclexplode(d.datacl) a
        JOIN pg_roles r ON r.oid = a.grantee
        WHERE d.datname = ${tenant} AND a.privilege_type = 'CONNECT' AND a.grantee <> d.datdba
        ORDER BY r.rolname`,
    parseRoleName,
  );
}

/**
 * Refuses unless the tenant's go-live record shows it has not gone live (ADR 0095). Read as the tenant's migrator,
 * which owns `sys`: the admin holds that login switch-only (`prepareTenantDatabase`), so `SET LOCAL ROLE` needs no
 * migrator password, and `recreate` still repairs a tenant whose password is out of step. Fails closed: a missing
 * table, a failed switch or any read error refuses too.
 */
async function refuseIfLive(admin: DatabaseConfig, tenant: string): Promise<void> {
  const tenantDb = createDatabase({ ...admin, url: tenantDatabaseUrl(admin.url, tenant), maxConnections: 1 });
  let record: GoLive | undefined;
  try {
    record = await tenantDb.transaction(async (tx) => {
      await tx.execute(ddl(`SET LOCAL ROLE ${quoteIdent(loginName(tenant, DB_MIGRATOR_BASE))}`));
      return readGoLive(tx);
    });
  } catch (error) {
    // Library errors redact URLs and never hold a password; the database's code says why
    const reason = error instanceof DatabaseQueryError && error.code !== undefined ? { code: error.code } : {};
    const why = error instanceof Error ? error.message : String(error);
    throw new DatabaseQueryError(`dropping ${tenant} is refused: its go-live record could not be read (${why})`, '', reason);
  } finally {
    // Closed before the drop, whose FORCE would end this session too
    await tenantDb.close();
  }
  if (record !== undefined) {throw new Error(`dropping ${tenant} is refused: it is live since ${record.since}, and a live tenant is never dropped`);}
}

/**
 * Drops a tenant's database and every login that may connect to it, as the admin that created them: the inverse of
 * `bootstrapTenant`, for a tenant whose data may be lost (#254), and refused for a live one (ADR 0095). Logins are
 * found by their CONNECT grant, so logins an earlier naming scheme made go too, and never another tenant's. Group
 * roles stay: they are server-wide, and another tenant may use them. With no database there is nothing to find, so a
 * second run drops nothing.
 */
export async function dropTenant(admin: DatabaseConfig, tenant: string): Promise<{ database: boolean; logins: string[] }> {
  if (!isTenantName(tenant)) {throw new TypeError(`tenant must be ${TENANT_NAME_RULE}`);}
  const adminDb = createDatabase({ ...admin, maxConnections: 1 });
  try {
    if (!(await exists(adminDb, sql`SELECT 1 FROM pg_database WHERE datname = ${tenant}`))) {return { database: false, logins: [] };}
    await refuseIfLive(admin, tenant);
    const logins = await connectGrantees(adminDb, tenant);
    // PostgreSQL refuses DROP DATABASE inside a transaction. FORCE first ends the sessions services still hold, which
    // RDS's master user may do: rds_superuser "can stop any connections by using pg_terminate_backend" (RDS User Guide,
    // "Understanding the rds_superuser role")
    await adminDb.execute(ddl(`DROP DATABASE ${quoteIdent(tenant)} WITH (FORCE)`));
    try {
      // Names read from the catalog, quoted here; all or none, so the error below names every login still there
      await adminDb.transaction(async (tx) => {
        for (const login of logins) {await tx.execute(ddl(`DROP ROLE ${quoteIdent(login)}`));}
      });
    } catch (error) {
      const reason = error instanceof DatabaseQueryError && error.code !== undefined ? { code: error.code } : {};
      throw new DatabaseQueryError(`dropping the logins of ${tenant} failed: ${logins.join(', ')}`, '', reason);
    }
    return { database: true, logins };
  } finally {
    await adminDb.close();
  }
}
