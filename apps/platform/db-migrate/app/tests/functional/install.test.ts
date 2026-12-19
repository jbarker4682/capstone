import { randomBytes } from 'node:crypto';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FIN_READER, FIN_WRITER, ROLE_KEYS } from 'platform-shared-fin-data';
import {
  DEMO_AUDITOR_USER_ID,
  DEMO_CEO_USER_ID,
  DEMO_MANAGER_USER_ID,
  LOCAL_USER_ID,
  roles,
  SYSTEM_AUDIT_USER_ID,
  SYSTEM_DB_MIGRATE_USER_ID,
  titles,
} from 'platform-shared-iam-data';
import { lookupRows, matcher } from 'platform-shared-iam-data/schema';
import {
  baseOfGroup,
  createDatabase,
  DatabaseQueryError,
  DB_MIGRATOR_BASE,
  DB_MIGRATOR_GROUP,
  loginName,
  sql,
  type Database,
  type Queryable,
  type SqlStatement,
} from 'platform-shared-postgres';
import { captureLogLines } from 'tools-observability';
import { createRdsLikeAdmin, type RdsLikeAdmin } from 'tools-test-isolated/postgres';
import { APP_ID, droppedMessage, TENANT_GROUPS, TENANT_LOGINS, TENANT_ORCHESTRATIONS } from '../../src/commands.ts';
import { droppedGroupsMessage } from '../../src/job-commands/drop-undeclared-groups-command.ts';
import { liveMessage } from '../../src/job-commands/go-live-command.ts';
import { runJob } from '../../src/job.ts';
import { PERSONA_LOGINS, personaOf } from '../../src/personas.ts';
import {
  APP_VERSION,
  AUDITOR,
  cleanUp,
  expectedMigrations,
  INSTALLED_DOMAINS,
  jobSecretEnv,
  login,
  migrateTenant,
  newTenant,
  newTraceId,
  open,
  type Installed,
} from './installed-tenant.ts';

// US1 scenarios 1-4 and FR-028a: the job's group list and its migrate step, against a real server.

function text(row: unknown, key: string): string {
  const value: unknown = typeof row === 'object' && row !== null ? Reflect.get(row, key) : undefined;
  if (typeof value !== 'string') {throw new TypeError(`expected text in column ${key}`);}
  return value;
}

async function column(db: Queryable, statement: SqlStatement, key: string): Promise<string[]> {
  return db.query(statement, (row) => text(row, key));
}

async function identities(db: Database, statement: SqlStatement): Promise<Record<string, string>[]> {
  const keys = ['user_id', 'app_id', 'app_version', 'db_role'];
  return db.query(statement, (row) => Object.fromEntries(keys.map((key) => [key, text(row, key)])));
}

afterAll(cleanUp);

describe('install', () => {
  let first: Installed;
  let auditor: Database;
  const traceId = newTraceId();
  let applied: string[];

  beforeAll(async () => {
    first = await newTenant();
    applied = await migrateTenant(first, traceId);
    auditor = open(login(first.tenant, AUDITOR));
  });

  it('applies every domain, iam first', async () => {
    expect(applied[0]?.startsWith('iam/')).toBe(true);
    expect(applied).toEqual(await expectedMigrations());
  });

  it('creates the domain schemas and leaves public empty and closed to CREATE (scenario 1)', async () => {
    const schemas = await column(auditor, sql`SELECT nspname::text AS name FROM pg_namespace WHERE nspname IN ('iam', 'fin', 'sys') ORDER BY 1`, 'name');
    expect(schemas).toEqual(['fin', 'iam', 'sys']);
    const objects = await column(
      auditor,
      sql`SELECT ((SELECT count(*) FROM pg_class WHERE relnamespace = 'public'::regnamespace) + (SELECT count(*) FROM pg_proc WHERE pronamespace = 'public'::regnamespace))::text AS n`,
      'n',
    );
    expect(objects).toEqual(['0']);
    const migrator = open(login(first.tenant, DB_MIGRATOR_BASE));
    const refused = migrator.execute(sql`CREATE TABLE public.not_allowed (id int)`);
    await expect(refused).rejects.toBeInstanceOf(DatabaseQueryError);
    await expect(refused).rejects.toMatchObject({ code: '42501' });
  });

  it('creates the group roles and the tenant logins', async () => {
    const roles = await column(auditor, sql`SELECT rolname::text AS name FROM pg_roles ORDER BY 1`, 'name');
    const name = first.tenant.name;
    expect(roles).toEqual(
      expect.arrayContaining([DB_MIGRATOR_GROUP, ...TENANT_GROUPS, ...TENANT_LOGINS.map((base) => loginName(name, base))]),
    );
  });

  it('seeds seven categories, the roles and titles, the six users with their profiles, and the apps', async () => {
    // Generated from the lookup's declared rows; display order is the UI's, so they are compared by id
    expect(await column(auditor, sql`SELECT id FROM fin.categories ORDER BY id`, 'id')).toEqual(
      ['food', 'transport', 'housing', 'utilities', 'entertainment', 'health', 'other'].sort(),
    );
    // Role and title rows come from their lookups' declared rows
    expect(await column(auditor, sql`SELECT id FROM iam.roles ORDER BY id`, 'id')).toEqual(lookupRows(roles).map((row) => row.key).sort());
    expect(await column(auditor, sql`SELECT id FROM iam.titles ORDER BY id`, 'id')).toEqual(lookupRows(titles).map((row) => row.key).sort());
    const userIds = [SYSTEM_DB_MIGRATE_USER_ID, SYSTEM_AUDIT_USER_ID, LOCAL_USER_ID, DEMO_CEO_USER_ID, DEMO_MANAGER_USER_ID, DEMO_AUDITOR_USER_ID];
    expect(await column(auditor, sql`SELECT id::text AS id FROM iam.users ORDER BY id`, 'id')).toEqual(userIds.sort());
    expect(await column(auditor, sql`SELECT system_name FROM iam.users WHERE system_name IS NOT NULL ORDER BY 1`, 'system_name')).toEqual([
      'audit',
      'db-migrate',
    ]);
    expect(
      await column(auditor, sql`SELECT user_id::text || ' ' || display_name AS profile FROM iam.user_profiles ORDER BY user_id`, 'profile'),
    ).toEqual(
      [
        `${SYSTEM_DB_MIGRATE_USER_ID} Migration job`,
        `${SYSTEM_AUDIT_USER_ID} Audit export`,
        `${LOCAL_USER_ID} Local developer`,
        `${DEMO_CEO_USER_ID} Avery Collins`,
        `${DEMO_MANAGER_USER_ID} Jordan Patel`,
        `${DEMO_AUDITOR_USER_ID} Riley Morgan`,
      ].sort(),
    );
    expect(await column(auditor, sql`SELECT id FROM iam.apps ORDER BY id`, 'id')).toEqual([
      'platform-audit-app',
      'platform-chat-app',
      'platform-data-mcp-app',
      'platform-db-migrate-app',
    ]);
  });

  it('records history, seed rows, and change rows as the migration job, with the run trace (FR-048)', async () => {
    // Business rows record current_user and change rows session_user; the job connects as its login, which unlike a
    // service login never starts as its group (ADR 0070), so both are it
    const expected = { user_id: SYSTEM_DB_MIGRATE_USER_ID, app_id: APP_ID, app_version: APP_VERSION, db_role: loginName(first.tenant.name, DB_MIGRATOR_BASE) };
    // Table names cannot be parameters, so each statement is written out
    const statements = [
      sql`SELECT created_by_user_id::text AS user_id, created_by_app_id AS app_id, created_by_app_version AS app_version, created_by_db_role AS db_role FROM sys.schema_migrations`,
      sql`SELECT created_by_user_id::text AS user_id, created_by_app_id AS app_id, created_by_app_version AS app_version, created_by_db_role AS db_role FROM iam.users`,
      sql`SELECT created_by_user_id::text AS user_id, created_by_app_id AS app_id, created_by_app_version AS app_version, created_by_db_role AS db_role FROM iam.user_profiles`,
      sql`SELECT created_by_user_id::text AS user_id, created_by_app_id AS app_id, created_by_app_version AS app_version, created_by_db_role AS db_role FROM iam.apps`,
      sql`SELECT created_by_user_id::text AS user_id, created_by_app_id AS app_id, created_by_app_version AS app_version, created_by_db_role AS db_role FROM iam.roles`,
      sql`SELECT created_by_user_id::text AS user_id, created_by_app_id AS app_id, created_by_app_version AS app_version, created_by_db_role AS db_role FROM iam.titles`,
      sql`SELECT created_by_user_id::text AS user_id, created_by_app_id AS app_id, created_by_app_version AS app_version, created_by_db_role AS db_role FROM fin.categories`,
      sql`SELECT created_by_user_id::text AS user_id, created_by_app_id AS app_id, created_by_app_version AS app_version, created_by_db_role AS db_role FROM iam.user_changes`,
      sql`SELECT created_by_user_id::text AS user_id, created_by_app_id AS app_id, created_by_app_version AS app_version, created_by_db_role AS db_role FROM iam.user_profile_changes`,
      sql`SELECT created_by_user_id::text AS user_id, created_by_app_id AS app_id, created_by_app_version AS app_version, created_by_db_role AS db_role FROM iam.role_changes`,
      sql`SELECT created_by_user_id::text AS user_id, created_by_app_id AS app_id, created_by_app_version AS app_version, created_by_db_role AS db_role FROM iam.title_changes`,
      sql`SELECT created_by_user_id::text AS user_id, created_by_app_id AS app_id, created_by_app_version AS app_version, created_by_db_role AS db_role FROM fin.category_changes`,
    ];
    for (const statement of statements) {
      const rows = await identities(auditor, statement);
      expect(rows.length).toBeGreaterThan(0);
      expect(rows).toEqual(rows.map(() => expected));
    }
    expect(new Set(await column(auditor, sql`SELECT trace_id FROM sys.schema_migrations`, 'trace_id'))).toEqual(new Set([traceId]));
    // A seed row's change row carries the run's trace, so the audit trail links the seed to this run
    expect(
      await column(auditor, sql`SELECT trace_id FROM iam.user_changes WHERE user_id = ${LOCAL_USER_ID}::uuid AND kind = 'created'`, 'trace_id'),
    ).toEqual([traceId]);
  });

  // The job's persona registry and iam's persona migration name the same users, so they cannot drift (spec 014 T007)
  it('has a live profile for each persona the job seeds, with its login and user id', async () => {
    const profiles = await auditor.query(
      sql`SELECT p.login, p.user_id::text AS user_id FROM iam.user_profiles p JOIN iam.users u ON u.id = p.user_id WHERE p.deleted_at IS NULL AND u.deleted_at IS NULL`,
      (row) => ({ login: text(row, 'login'), userId: text(row, 'user_id') }),
    );
    for (const persona of PERSONA_LOGINS) {expect(profiles).toContainEqual({ login: persona, userId: personaOf(persona).userId });}
  });

  // Here, not in iam-data, since iam cannot import the domains that declare access (fin depends on iam); the job
  // depends on all of them (ADR 0090). Kinds are users.kind's fixed contract; no role is named
  it('every role row is person-assignable or held only by system users (ADR 0090)', async () => {
    // Person-assignable: a role with access in at least one installed domain, derived from every domain's declaration
    const assignable = new Set(INSTALLED_DOMAINS.flatMap((domain) => [...domain.access.keys()]));
    const liveRoles = await column(auditor, sql`SELECT id FROM iam.roles WHERE deleted_at IS NULL ORDER BY id`, 'id');
    const holders = await auditor.query(
      sql`SELECT p.role_id, u.kind FROM iam.user_profiles p JOIN iam.users u ON u.id = p.user_id WHERE p.deleted_at IS NULL AND u.deleted_at IS NULL`,
      (row) => ({ role: text(row, 'role_id'), kind: text(row, 'kind') }),
    );
    expect(assignable.size).toBeGreaterThan(0);
    for (const role of assignable) {expect(liveRoles).toContain(role);}
    for (const role of liveRoles.filter((key) => !assignable.has(key))) {
      expect(new Set(holders.filter((holder) => holder.role === role).map((holder) => holder.kind))).toEqual(new Set(['system']));
    }
    for (const { role } of holders.filter((holder) => holder.kind === 'person')) {expect(assignable.has(role)).toBe(true);}
    // fin is the only domain declaring access today
    expect(new Set(ROLE_KEYS)).toEqual(assignable);
  });

  it("lets the fin logins use the matcher's operator in sys (ADR 0049)", async () => {
    // migrate() installs it from the job's extension list, not a migration file (issue #140)
    expect(await column(auditor, sql`SELECT extnamespace::regnamespace::text AS schema FROM pg_extension WHERE extname = 'pg_trgm'`, 'schema')).toEqual(['sys']);
    const reader = open(login(first.tenant, baseOfGroup(FIN_READER)));
    // The reader sets the matcher's threshold for its transaction, then runs the matcher's operator (ADR 0096)
    const matched = await reader.transaction(async (tx) => {
      await matcher.prepare?.(tx);
      return column(tx, sql`SELECT id FROM fin.categories WHERE label OPERATOR(sys.%>) ${'Fod'}`, 'id');
    });
    expect(matched).toEqual(['food']);
  });

  it("starts each orchestrator's login as itself, able to switch to each member but holding none of their rights (ADR 0070)", async () => {
    expect(TENANT_ORCHESTRATIONS.length).toBeGreaterThan(0);
    for (const { base, members } of TENANT_ORCHESTRATIONS) {
      const orchestrator = open(login(first.tenant, base));
      // No default role: a service login would start as its group
      expect(await column(orchestrator, sql`SELECT current_user AS name`, 'name')).toEqual([loginName(first.tenant.name, base)]);
      for (const member of members) {
        const rights = await orchestrator.query(
          sql`SELECT pg_has_role(current_user, ${member}, 'SET') AS can_switch, pg_has_role(current_user, ${member}, 'USAGE') AS holds_rights`,
          (row) => row,
        );
        expect(rights).toEqual([{ can_switch: true, holds_rights: false }]);
      }
    }
  });

  it('applies nothing on a second run (scenario 2)', async () => {
    expect(await migrateTenant(first)).toEqual([]);
  });
});

describe('two installs', () => {
  it('apply each file once when two runs start together (scenario 3)', async () => {
    const tenant = await newTenant();
    const [one, two] = await Promise.all([migrateTenant(tenant), migrateTenant(tenant)]);
    const all = [...(one ?? []), ...(two ?? [])].sort();
    expect(all).toEqual([...new Set(all)]);
    expect(all).toHaveLength((await expectedMigrations()).length);
  });

  it("keep each tenant's logins out of the other tenant's database (scenario 4)", async () => {
    const [a, b] = [await newTenant(), await newTenant()];
    const intruder = login(a.tenant, baseOfGroup(FIN_WRITER));
    const url = new URL(intruder.url);
    url.pathname = `/${b.tenant.name}`;
    const crossed = open({ url: url.href, password: intruder.password });
    // The same login and password reach its own database, so the refusal is the other tenant's CONNECT grant
    await expect(open(intruder).execute(sql`SELECT 1`)).resolves.toBe(1);
    await expect(crossed.execute(sql`SELECT 1`)).rejects.toThrow();
  });
});

// Spec 013 FR-014 and critique R2-C3: on RDS the admin is rds_superuser (CREATEDB, CREATEROLE, not a superuser), and
// the job connects to ADMIN_DATABASE_URL's database first, then to the tenant's
describe('install as an admin that is not a superuser', () => {
  let rdsAdmin: RdsLikeAdmin;
  let build: string;
  // `r` and four hex digits: within the tenant rule (ADR 0070), and never a test tenant's `t` name
  const tenant = `r${randomBytes(2).toString('hex')}`;
  let env: Readonly<Record<string, string | undefined>>;
  // The routine function's settings (ADR 0098): a base URL with no login, and no admin URL or admin password
  let routineEnv: Readonly<Record<string, string | undefined>>;

  async function job(command: string, jobEnv = env): Promise<{ code: number; stdout: string[]; logged: unknown[] }> {
    const [stdout, stderr] = [captureLogLines(), captureLogLines()];
    const io = { folder: build, stdout: stdout.stream, stderr: stderr.stream };
    const { exitCode: code } = await runJob([command], jobEnv, io);
    const lines = (text: string) => text.split('\n').filter((line) => line !== '');
    return { code, stdout: lines(stdout.text()), logged: lines(stderr.text()).map((line): unknown => JSON.parse(line)) };
  }

  async function install(): Promise<{ code: number; stdout: string[] }> {
    const { code, stdout } = await job('install');
    return { code, stdout };
  }

  /**
   * Creates plain NOLOGIN roles as the RDS-like admin, which so manages them. The names reach the server as a setting,
   * never as SQL text, and `format`'s `%I` quotes each.
   */
  async function createRolesAsAdmin(names: readonly string[]): Promise<void> {
    const db = createDatabase({ url: rdsAdmin.url, password: rdsAdmin.password, maxConnections: 1 });
    try {
      await db.transaction(async (tx) => {
        await tx.execute(sql`SELECT set_config('capstone.new_roles', ${names.join(',')}, true)`);
        await tx.execute(
          sql`DO $$ DECLARE name text; BEGIN
                FOREACH name IN ARRAY string_to_array(current_setting('capstone.new_roles'), ',') LOOP
                  EXECUTE format('CREATE ROLE %I NOLOGIN', name);
                END LOOP;
              END $$`,
        );
      });
    } finally {
      await db.close();
    }
  }

  beforeAll(async () => {
    // A superuser-bootstrapped tenant first, so the server-wide group roles exist, as RDS's admin would have made them
    await newTenant();
    build = await mkdtemp(join(tmpdir(), 'db-migrate-rds-build-'));
    await writeFile(join(build, 'package.json'), JSON.stringify({ version: APP_VERSION }));
    await mkdir(join(build, 'migrations'));
    for (const domain of INSTALLED_DOMAINS) {await symlink(domain.migrations, join(build, 'migrations', domain.name));}
    // ADMIN on the orchestrator groups too: the bootstrap grants each to its tenant's orchestrator login
    rdsAdmin = await createRdsLikeAdmin({ groups: [...TENANT_GROUPS, ...TENANT_ORCHESTRATIONS.map(({ group }) => group)] });
    // A new password for each of the tenant's logins, generated here as the developer's Bitwarden project holds them
    const passwords = Object.fromEntries(TENANT_LOGINS.map((base) => [base, randomBytes(24).toString('base64url')]));
    env = { ADMIN_DATABASE_URL: rdsAdmin.url, TENANT: tenant, ...jobSecretEnv(passwords, rdsAdmin.password) };
    const base = new URL(rdsAdmin.url);
    base.username = '';
    routineEnv = { DATABASE_URL: base.href, TENANT: tenant, ...jobSecretEnv(passwords) };
  });

  afterAll(async () => {
    // The tenant's database and logins, then the admin that owns and granted them
    await rdsAdmin.drop();
    await rm(build, { recursive: true, force: true });
  });

  it('creates the tenant and applies every migration, and a second run changes nothing', async () => {
    expect(await install()).toEqual({ code: 0, stdout: ['created', ...(await expectedMigrations())] });
    expect(await install()).toEqual({ code: 0, stdout: ['exists', 'nothing to apply'] });
  });

  it('recreate drops the database and every login, logs them, then installs the tenant afresh (#254)', async () => {
    await install();
    // Name order, as the catalog returns them (a role name sorts in "C" order)
    const logins = TENANT_LOGINS.map((base) => loginName(tenant, base)).sort();
    const { code, stdout, logged } = await job('recreate');
    expect({ code, stdout }).toEqual({
      code: 0,
      stdout: [droppedMessage(tenant, { database: true, logins }), 'created', ...(await expectedMigrations())],
    });
    expect(logged).toContainEqual(expect.objectContaining({ message: 'dropped', tenant, database: true, logins }));
    expect(await install()).toEqual({ code: 0, stdout: ['exists', 'nothing to apply'] });
  });

  // Every declared group the admin manages has members, so one the job left out of its list would be refused or dropped
  it('drop-undeclared-groups drops the group roles the admin manages that nothing declares, and logs them; again drops none (#256)', async () => {
    await install();
    const undeclared = [`u${randomBytes(4).toString('hex')}`, `u${randomBytes(4).toString('hex')}`].sort();
    await createRolesAsAdmin(undeclared);
    const dropped = await job('drop-undeclared-groups');
    expect({ code: dropped.code, stdout: dropped.stdout }).toEqual({ code: 0, stdout: [droppedGroupsMessage(undeclared)] });
    expect(dropped.logged).toContainEqual(expect.objectContaining({ message: 'dropped_groups', roles: undeclared }));
    const again = await job('drop-undeclared-groups');
    expect({ code: again.code, stdout: again.stdout }).toEqual({ code: 0, stdout: [droppedGroupsMessage([])] });
    expect(await install()).toEqual({ code: 0, stdout: ['exists', 'nothing to apply'] });
  });

  it('migrate runs with no admin URL or admin password, as the routine function does (ADR 0098)', async () => {
    await install();
    const { code, stdout } = await job('migrate', routineEnv);
    expect({ code, stdout }).toEqual({ code: 0, stdout: ['nothing to apply'] });
  });

  // Last in this block: a live tenant is never dropped, so afterAll's superuser drop removes it. go-live runs as the
  // routine function does, with no admin URL or admin password (ADR 0098)
  it('go-live marks the tenant live once; recreate is then refused and the tenant stays (ADR 0095)', async () => {
    await install();
    const first = await job('go-live', routineEnv);
    const live = first.logged.find((line) => typeof line === 'object' && line !== null && 'message' in line && line.message === 'live');
    const since = typeof live === 'object' && live !== null && 'since' in live && typeof live.since === 'string' ? live.since : '';
    expect({ code: first.code, stdout: first.stdout }).toEqual({ code: 0, stdout: [liveMessage(tenant, { already: false, since, traceId: '' })] });
    expect(live).toMatchObject({ tenant, already: false });
    const repeat = await job('go-live', routineEnv);
    expect({ code: repeat.code, stdout: repeat.stdout }).toEqual({ code: 0, stdout: [liveMessage(tenant, { already: true, since, traceId: '' })] });
    const refused = await job('recreate');
    expect({ code: refused.code, stdout: refused.stdout }).toEqual({ code: 1, stdout: [] });
    expect(refused.logged).toContainEqual(
      expect.objectContaining({ message: 'failed', command: 'recreate', error: `dropping ${tenant} is refused: it is live since ${since}, and a live tenant is never dropped` }),
    );
    expect(await install()).toEqual({ code: 0, stdout: ['exists', 'nothing to apply'] });
  });
});
