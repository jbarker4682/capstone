import { randomBytes, randomUUID } from 'node:crypto';
import { copyFile, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  AUDIT_READER,
  baseOfGroup,
  bootstrapTenant,
  createDatabase,
  DB_MIGRATOR_BASE,
  migrate,
  MigrationError,
  sql,
  tenantRoleNames,
  withSettings,
  type Database,
} from 'platform-shared-postgres';
import { createTestTenant, type TestTenant } from 'tools-test-isolated/postgres';
import { z } from 'zod';
import {
  DEMO_AUDITOR_USER_ID,
  DEMO_CEO_USER_ID,
  DEMO_MANAGER_USER_ID,
  iamDomain,
  LOCAL_USER_ID,
  REQUIRED_EXTENSIONS,
  SYSTEM_AUDIT_USER_ID,
  SYSTEM_DB_MIGRATE_USER_ID,
} from '../../src/index.ts';

// The persona migration (spec 014 data-model.md, expand/contract): sync adds the role and title lookups and the
// nullable profile columns (A), add-sql inserts the personas and fills the existing profiles (B), sync makes the
// columns required (C). Each case starts from an empty tenant database.

const MIGRATION = { userId: SYSTEM_DB_MIGRATE_USER_ID, appId: 'platform-db-migrate-app', appVersion: '0.1.0' };
const traceId = () => randomBytes(16).toString('hex');

// Migrations are named by schema sync (A, C) and by the add-sql run (B); their versions are read from the folder
const NAMES = {
  lookups: 'update_iam_roles_and_titles_and_user_profiles_tables',
  personas: 'seed_persona_users_and_profiles',
  required: 'alter_login_and_role_id_and_title_id_columns_in_iam_user_profiles_table',
};

interface Migration {
  readonly fileName: string;
  readonly version: number;
}

async function migrationNamed(name: string): Promise<Migration> {
  const fileName = (await readdir(iamDomain.migrations)).find((each) => each.endsWith(`_${name}.sql`));
  if (fileName === undefined) throw new Error(`iam has no migration named ${name}`);
  return { fileName, version: Number(fileName.slice(0, 4)) };
}

interface Migrated {
  readonly tenant: TestTenant;
  readonly migrator: Database;
  readonly auditor: Database;
  close(): Promise<void>;
}

/** A fresh tenant with the migrator and the audit reader, nothing migrated yet. */
async function emptyTenant(): Promise<Migrated> {
  const tenant = await createTestTenant({ groups: iamDomain.groups, bootstrap: bootstrapTenant, names: tenantRoleNames });
  const migratorLogin = tenant.logins[DB_MIGRATOR_BASE];
  const auditorLogin = tenant.logins[baseOfGroup(AUDIT_READER)];
  if (migratorLogin === undefined || auditorLogin === undefined) throw new Error('the test tenant lacks a login');
  const migrator = createDatabase(migratorLogin);
  const auditor = createDatabase(auditorLogin);
  return {
    tenant,
    migrator,
    auditor,
    async close() {
      await auditor.close();
      await migrator.close();
      await tenant.drop();
    },
  };
}

/** Migrates as the migration job does: the migrator login, the job's identity and a run's trace id. */
function migrateIam(migrator: Database, folder = iamDomain.migrations): Promise<unknown> {
  return migrate(migrator, { folder, domain: 'iam', identity: { ...MIGRATION, traceId: traceId() }, extensions: REQUIRED_EXTENSIONS });
}

const identityRow = z.object({
  id: z.string(),
  kind: z.string(),
  login: z.string(),
  first_name: z.string().nullable(),
  last_name: z.string().nullable(),
  display_name: z.string(),
  role_id: z.string(),
  title: z.string(),
});

const appliedVersion = z.object({ version: z.number() });

it('an empty database resolves all six identity rows', async () => {
  const db = await emptyTenant();
  try {
    await migrateIam(db.migrator);
    const rows = await db.auditor.query(
      sql`SELECT u.id::text AS id, u.kind, p.login, p.first_name, p.last_name, p.display_name, p.role_id, t.label AS title
        FROM iam.users u
        JOIN iam.user_profiles p ON p.user_id = u.id
        JOIN iam.roles r ON r.id = p.role_id
        JOIN iam.titles t ON t.id = p.title_id
        ORDER BY u.id`,
      (row) => identityRow.parse(row),
    );
    // data-model.md "Predefined Users & Persona Seeds", the spec's published table
    expect(rows).toEqual([
      { id: SYSTEM_DB_MIGRATE_USER_ID, kind: 'system', login: 'system.db-migrate', first_name: null, last_name: null, display_name: 'Migration job', role_id: 'system', title: 'Service Account' },
      { id: SYSTEM_AUDIT_USER_ID, kind: 'system', login: 'system.audit', first_name: null, last_name: null, display_name: 'Audit export', role_id: 'system', title: 'Service Account' },
      { id: LOCAL_USER_ID, kind: 'person', login: 'local.developer', first_name: 'Local', last_name: 'Developer', display_name: 'Local developer', role_id: 'member', title: 'Developer' },
      { id: DEMO_CEO_USER_ID, kind: 'person', login: 'avery.collins', first_name: 'Avery', last_name: 'Collins', display_name: 'Avery Collins', role_id: 'member', title: 'CEO' },
      { id: DEMO_MANAGER_USER_ID, kind: 'person', login: 'jordan.patel', first_name: 'Jordan', last_name: 'Patel', display_name: 'Jordan Patel', role_id: 'member', title: 'Business Manager' },
      { id: DEMO_AUDITOR_USER_ID, kind: 'person', login: 'riley.morgan', first_name: 'Riley', last_name: 'Morgan', display_name: 'Riley Morgan', role_id: 'auditor', title: 'Auditor' },
    ]);
  } finally {
    await db.close();
  }
});

it('the migration job wrote every change row', async () => {
  const db = await emptyTenant();
  try {
    await migrateIam(db.migrator);
    const writer = z.object({ by: z.string(), rows: z.number() });
    const changes = {
      role_changes: sql`SELECT created_by_user_id::text AS by, count(*)::integer AS rows FROM iam.role_changes GROUP BY 1`,
      title_changes: sql`SELECT created_by_user_id::text AS by, count(*)::integer AS rows FROM iam.title_changes GROUP BY 1`,
      user_changes: sql`SELECT created_by_user_id::text AS by, count(*)::integer AS rows FROM iam.user_changes GROUP BY 1`,
      user_profile_changes: sql`SELECT created_by_user_id::text AS by, count(*)::integer AS rows FROM iam.user_profile_changes GROUP BY 1`,
    };
    for (const [table, statement] of Object.entries(changes)) {
      const writers = await db.auditor.query(statement, (row) => writer.parse(row));
      expect([table, writers.map((item) => item.by)]).toEqual([table, [SYSTEM_DB_MIGRATE_USER_ID]]);
      expect(writers[0]?.rows).toBeGreaterThan(0);
    }
  } finally {
    await db.close();
  }
});

it('migration B follows the lookup rows', async () => {
  const [lookups, personas] = await Promise.all([migrationNamed(NAMES.lookups), migrationNamed(NAMES.personas)]);
  const db = await emptyTenant();
  try {
    await migrateIam(db.migrator);
    const recorded = async (version: number) =>
      db.auditor.query(sql`SELECT version FROM sys.schema_migrations WHERE domain = 'iam' AND version = ${version}`, (row) => appliedVersion.parse(row));
    expect(await recorded(lookups.version)).toEqual([{ version: lookups.version }]);
    expect(await recorded(personas.version)).toEqual([{ version: personas.version }]);
    expect(personas.version).toBeGreaterThan(lookups.version);
  } finally {
    await db.close();
  }
});

it('an unexpected profile stops the contract step', async () => {
  const [personas, required] = await Promise.all([migrationNamed(NAMES.personas), migrationNamed(NAMES.required)]);
  const upToPersonas = await mkdtemp(join(tmpdir(), 'iam-up-to-personas-'));
  const db = await emptyTenant();
  try {
    const files = (await readdir(iamDomain.migrations)).filter((each) => each.endsWith('.sql') && Number(each.slice(0, 4)) <= personas.version);
    for (const file of files) await copyFile(join(iamDomain.migrations, file), join(upToPersonas, file));
    await migrateIam(db.migrator, upToPersonas);

    // A person whose profile the persona migration does not know, so it has no login
    const extra = randomUUID();
    const context = { 'ctx.user_id': MIGRATION.userId, 'ctx.app_id': MIGRATION.appId, 'ctx.app_version': MIGRATION.appVersion, 'ctx.trace_id': traceId() };
    await withSettings(db.migrator, context, async (tx) => {
      await tx.execute(sql`INSERT INTO iam.users (id, kind) VALUES (${extra}::uuid, 'person')`);
      await tx.execute(sql`INSERT INTO iam.user_profiles (user_id, display_name) VALUES (${extra}::uuid, 'Unexpected person')`);
    });

    const failure: unknown = await migrateIam(db.migrator).then(
      () => undefined,
      (thrown: unknown) => thrown,
    );
    expect(failure).toBeInstanceOf(MigrationError);
    expect(failure instanceof MigrationError ? failure.migration : '').toBe(required.fileName);
    expect(failure instanceof Error ? failure.message : '').toContain('login');

    const recorded = await db.auditor.query(
      sql`SELECT version FROM sys.schema_migrations WHERE domain = 'iam' AND version = ${required.version}`,
      (row) => appliedVersion.parse(row),
    );
    expect(recorded).toEqual([]);
    const profile = z.object({ display_name: z.string(), login: z.string().nullable(), role_id: z.string().nullable(), title_id: z.string().nullable() });
    const extraProfile = await db.auditor.query(
      sql`SELECT display_name, login, role_id, title_id FROM iam.user_profiles WHERE user_id = ${extra}::uuid`,
      (row) => profile.parse(row),
    );
    expect(extraProfile).toEqual([{ display_name: 'Unexpected person', login: null, role_id: null, title_id: null }]);
  } finally {
    await db.close();
    await rm(upToPersonas, { recursive: true, force: true });
  }
});
