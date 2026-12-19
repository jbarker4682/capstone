import { createHash } from 'node:crypto';
import { cp, mkdtemp, readFile, rm, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createTestDatabase, type TestDatabase } from 'tools-test-isolated/postgres';
import {
  AUDIT_READER,
  createDatabase,
  DatabaseQueryError,
  markTenantLive,
  migrate,
  MigrationError,
  sql,
  type Database,
  type MigrationIdentity,
} from '../../src/index.ts';
import { createGroupRoles } from '../../src/bootstrap.ts';
import { NO_GO_LIVE_TABLE } from '../../src/mark-tenant-live.ts';
import { parseValue } from './support/sample-table.ts';

const FIXTURES = fileURLToPath(new URL('./fixtures/migrations/', import.meta.url));
const SAMPLE = '0001_create_sample_records.sql';
const IDENTITY: MigrationIdentity = {
  userId: '00000000-0000-4000-8000-000000000001',
  appId: 'platform-db-migrate-app',
  appVersion: '0.1.0',
  traceId: '4bf92f3577b34da6a3ce929d0e0e4736',
};

interface Case {
  folder: string;
  url: string;
  db: Database;
}

let testDatabase: TestDatabase | undefined;
let current: Case | undefined;
let second: Database | undefined;

// Each case gets its own folder and database, so no case sees another's files or history (critique R1-C1). The
// sys schema and the audit group, which migrate() grants to, are made here as the tenant bootstrap would make them
// (spec 011 contracts/roles.md step 4, ADR 0073). The group is server-wide and test files run in parallel, so it is
// created through the bootstrap's own helper, which counts a group another file creates at the same moment, in any
// database, as existing (#231).
async function newCase(): Promise<Case> {
  const folder = await mkdtemp(join(tmpdir(), 'migrations-'));
  await cp(FIXTURES, folder, { recursive: true });
  testDatabase = await createTestDatabase();
  current = { folder, url: testDatabase.url, db: createDatabase({ url: testDatabase.url }) };
  await current.db.execute(sql`CREATE SCHEMA sys`);
  await current.db.transaction((tx) => createGroupRoles(tx, [AUDIT_READER]));
  return current;
}

function finIn(folder: string) {
  return { folder, domain: 'fin', identity: IDENTITY, extensions: [] };
}

afterEach(async () => {
  await second?.close();
  second = undefined;
  await current?.db.close();
  await testDatabase?.drop();
  if (current) {await rm(current.folder, { recursive: true, force: true });}
  current = undefined;
  testDatabase = undefined;
});

async function tableExists(db: Database, table: string): Promise<unknown[]> {
  return db.query(sql`SELECT to_regclass(${table}) IS NOT NULL AS value`, parseValue);
}

async function recordedVersions(db: Database, domain = 'fin'): Promise<unknown[]> {
  return db.query(
    sql`SELECT version AS value FROM sys.schema_migrations WHERE domain = ${domain} ORDER BY version`,
    parseValue,
  );
}

async function migrationError(promise: Promise<unknown>): Promise<MigrationError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof MigrationError) {return error;}
    throw error;
  }
  throw new Error('expected migrate to reject');
}

test('an empty database gets every migration, in order, each recorded', async () => {
  const { folder, db } = await newCase();
  expect(await migrate(db, finIn(folder))).toEqual({ applied: [SAMPLE] });
  expect(await tableExists(db, 'sample_records')).toEqual([true]);
  const checksum = createHash('sha256')
    .update(await readFile(join(folder, SAMPLE), 'utf8'))
    .digest('hex');
  expect(await db.query(sql`SELECT checksum AS value FROM sys.schema_migrations`, parseValue)).toEqual([checksum]);
});

test('a second run changes nothing and reports nothing applied', async () => {
  const { folder, db } = await newCase();
  await migrate(db, finIn(folder));
  expect(await migrate(db, finIn(folder))).toEqual({ applied: [] });
  expect(await recordedVersions(db)).toEqual([1]);
});

test('two runs started together apply each migration once (spec 011 FR-029)', async () => {
  const { folder, url, db } = await newCase();
  await writeFile(join(folder, '0002_second.sql'), 'CREATE TABLE second_table (id integer);');
  // A second pool stands in for a second process migrating the same database
  second = createDatabase({ url });
  const [first, other] = await Promise.all([migrate(db, finIn(folder)), migrate(second, finIn(folder))]);
  expect([...first.applied, ...other.applied].sort()).toEqual([SAMPLE, '0002_second.sql']);
  expect(await recordedVersions(db)).toEqual([1, 2]);
});

test('two runs started together with different SQL for one version: one applies it, the other fails (PR #149 review)', async () => {
  const { folder, url, db } = await newCase();
  await migrate(db, finIn(folder));
  const otherFolder = await mkdtemp(join(tmpdir(), 'migrations-other-'));
  try {
    await cp(FIXTURES, otherFolder, { recursive: true });
    await writeFile(join(folder, '0002_second.sql'), 'CREATE TABLE second_a (id integer);');
    await writeFile(join(otherFolder, '0002_second.sql'), 'CREATE TABLE second_b (id integer);');
    second = createDatabase({ url });
    // Whichever run reads the history second is refused, before the lock or inside it
    const results = await Promise.allSettled([migrate(db, finIn(folder)), migrate(second, finIn(otherFolder))]);
    const failures = results.flatMap((result) => (result.status === 'rejected' ? [result.reason] : []));
    expect(failures).toHaveLength(1);
    expect(failures[0]).toBeInstanceOf(MigrationError);
    expect(failures[0]).toMatchObject({ migration: '0002_second.sql', message: '0002_second.sql changed after it was applied' });
    expect(await recordedVersions(db)).toEqual([1, 2]);
  } finally {
    await rm(otherFolder, { recursive: true, force: true });
  }
});

test('a failing migration leaves none of its changes and is not recorded; earlier ones stay', async () => {
  const { folder, db } = await newCase();
  await writeFile(join(folder, '0002_good.sql'), 'CREATE TABLE good_table (id integer);');
  await writeFile(join(folder, '0003_bad.sql'), 'CREATE TABLE bad_table (id integer);\nSELECT 1 / 0;');
  const error = await migrationError(migrate(db, finIn(folder)));
  expect(error.migration).toBe('0003_bad.sql');
  expect(error.message).toContain('division by zero');
  expect(await tableExists(db, 'good_table')).toEqual([true]);
  expect(await tableExists(db, 'bad_table')).toEqual([false]);
  expect(await recordedVersions(db)).toEqual([1, 2]);
});

test('a recorded migration missing from the folder stops the run before anything is applied', async () => {
  const { folder, db } = await newCase();
  await migrate(db, finIn(folder));
  await unlink(join(folder, SAMPLE));
  await writeFile(join(folder, '0002_next.sql'), 'CREATE TABLE next_table (id integer);');
  expect((await migrationError(migrate(db, finIn(folder)))).migration).toBe(SAMPLE);
  expect(await tableExists(db, 'next_table')).toEqual([false]);
});

test('an applied migration whose content changed stops the run before anything is applied', async () => {
  const { folder, db } = await newCase();
  await migrate(db, finIn(folder));
  await writeFile(join(folder, SAMPLE), 'CREATE TABLE changed_table (id integer);');
  await writeFile(join(folder, '0002_next.sql'), 'CREATE TABLE next_table (id integer);');
  expect((await migrationError(migrate(db, finIn(folder)))).migration).toBe(SAMPLE);
  expect(await tableExists(db, 'next_table')).toEqual([false]);
  expect(await recordedVersions(db)).toEqual([1]);
});

test('a migration older than one already applied stops the run (critique R1-C3)', async () => {
  const { folder, db } = await newCase();
  await writeFile(join(folder, '0003_later.sql'), 'CREATE TABLE later_table (id integer);');
  await migrate(db, finIn(folder));
  await writeFile(join(folder, '0002_late.sql'), 'CREATE TABLE late_table (id integer);');
  expect((await migrationError(migrate(db, finIn(folder)))).migration).toBe('0002_late.sql');
  expect(await tableExists(db, 'late_table')).toEqual([false]);
});

test('two domains keep separate histories, and each may use the same version', async () => {
  const { folder, db } = await newCase();
  const iamFolder = await mkdtemp(join(tmpdir(), 'migrations-iam-'));
  try {
    await writeFile(join(iamFolder, '0001_create_people.sql'), 'CREATE TABLE people (id integer);');
    expect(await migrate(db, { folder: iamFolder, domain: 'iam', identity: IDENTITY, extensions: [] })).toEqual({
      applied: ['0001_create_people.sql'],
    });
    expect(await migrate(db, finIn(folder))).toEqual({ applied: [SAMPLE] });
    expect(await recordedVersions(db, 'iam')).toEqual([1]);
    expect(await recordedVersions(db, 'fin')).toEqual([1]);
  } finally {
    await rm(iamFolder, { recursive: true, force: true });
  }
});

test('the history row and the rows a migration writes record the identity (spec 011 FR-048)', async () => {
  const { folder, db } = await newCase();
  await writeFile(
    join(folder, '0002_seed.sql'),
    `CREATE TABLE seeded (id integer, created_by_user_id uuid NOT NULL DEFAULT current_setting('ctx.user_id')::uuid);
     INSERT INTO seeded (id) VALUES (1);`,
  );
  await migrate(db, finIn(folder));
  const history = await db.query(
    sql`SELECT json_build_object('user', created_by_user_id, 'app', created_by_app_id,
          'version', created_by_app_version, 'trace', trace_id, 'role', created_by_db_role = current_user) AS value
        FROM sys.schema_migrations WHERE version = 2`,
    parseValue,
  );
  expect(history).toEqual([
    { user: IDENTITY.userId, app: IDENTITY.appId, version: IDENTITY.appVersion, trace: IDENTITY.traceId, role: true },
  ]);
  expect(await db.query(sql`SELECT created_by_user_id::text AS value FROM seeded`, parseValue)).toEqual([
    IDENTITY.userId,
  ]);
});

test('a first run grants the audit group its reads of the history (ADR 0073)', async () => {
  const { folder, db } = await newCase();
  await migrate(db, finIn(folder));
  const privileges = await db.query(
    sql`SELECT json_build_object('usage', has_schema_privilege(${AUDIT_READER}, 'sys', 'USAGE'),
          'select', has_table_privilege(${AUDIT_READER}, 'sys.schema_migrations', 'SELECT')) AS value`,
    parseValue,
  );
  expect(privileges).toEqual([{ usage: true, select: true }]);
});

test('the extensions are installed into sys before the files run, and a second run keeps them (issue #140)', async () => {
  const { folder, db } = await newCase();
  await writeFile(join(folder, '0002_uses_trgm.sql'), 'CREATE TABLE trgm_table (word text);\nCREATE INDEX trgm_idx ON trgm_table USING GIN (word sys.gin_trgm_ops);');
  const options = { ...finIn(folder), extensions: ['pg_trgm'] };
  expect(await migrate(db, options)).toEqual({ applied: [SAMPLE, '0002_uses_trgm.sql'] });
  expect(await migrate(db, options)).toEqual({ applied: [] });
  const installed = sql`SELECT n.nspname AS value FROM pg_extension e JOIN pg_namespace n ON n.oid = e.extnamespace WHERE e.extname = 'pg_trgm'`;
  expect(await db.query(installed, parseValue)).toEqual(['sys']);
});

test('an invalid trace id is refused before anything runs', async () => {
  const { folder, db } = await newCase();
  await expect(migrate(db, { ...finIn(folder), identity: { ...IDENTITY, traceId: 'not-hex' } })).rejects.toThrow(
    TypeError,
  );
  expect(await tableExists(db, 'sys.schema_migrations')).toEqual([false]);
});

test.each([
  ['UPDATE', sql`UPDATE sys.schema_migrations SET name = 'changed'`],
  ['DELETE', sql`DELETE FROM sys.schema_migrations`],
  ['TRUNCATE', sql`TRUNCATE sys.schema_migrations`],
])('%s on the history is refused, even for its owner (critique R5-C7)', async (_label, statement) => {
  const { folder, db } = await newCase();
  await migrate(db, finIn(folder));
  const refused = db.execute(statement);
  await expect(refused).rejects.toBeInstanceOf(DatabaseQueryError);
  await expect(refused).rejects.toMatchObject({ code: '42501' });
  expect(await recordedVersions(db)).toEqual([1]);
});

// Another run's trace id, for a second go-live call
const OTHER_TRACE_ID = '0af7651916cd43dd8448eb211c80319c';

test('a first run creates the go-live record table, empty, and grants the audit group its reads (ADR 0095)', async () => {
  const { folder, db } = await newCase();
  await migrate(db, finIn(folder));
  expect(await db.query(sql`SELECT count(*)::int AS value FROM sys.go_live`, parseValue)).toEqual([0]);
  expect(await db.query(sql`SELECT has_table_privilege(${AUDIT_READER}, 'sys.go_live', 'SELECT') AS value`, parseValue)).toEqual([true]);
});

test('a database migrated before the go-live record existed gets its table on the next run (ADR 0095)', async () => {
  const { folder, db } = await newCase();
  await migrate(db, finIn(folder));
  // As the demo's database was: a history, and no go-live record table
  await db.execute(sql`DROP TABLE sys.go_live`);
  expect(await migrate(db, finIn(folder))).toEqual({ applied: [] });
  expect(await tableExists(db, 'sys.go_live')).toEqual([true]);
});

test('markTenantLive writes one record with the identity; a second call writes none and returns the first (ADR 0095)', async () => {
  const { folder, db } = await newCase();
  await migrate(db, finIn(folder));
  const first = await markTenantLive(db, IDENTITY);
  expect(first).toEqual({ already: false, since: expect.any(String), traceId: IDENTITY.traceId });
  const record = await db.query(
    sql`SELECT json_build_object('user', created_by_user_id, 'app', created_by_app_id, 'version', created_by_app_version,
          'trace', trace_id, 'role', created_by_db_role = current_user,
          'since', date_trunc('milliseconds', created_at) = ${first.since}::timestamptz) AS value
        FROM sys.go_live`,
    parseValue,
  );
  expect(record).toEqual([
    { user: IDENTITY.userId, app: IDENTITY.appId, version: IDENTITY.appVersion, trace: IDENTITY.traceId, role: true, since: true },
  ]);
  expect(await markTenantLive(db, { ...IDENTITY, traceId: OTHER_TRACE_ID })).toEqual({ ...first, already: true });
  expect(await db.query(sql`SELECT count(*)::int AS value FROM sys.go_live`, parseValue)).toEqual([1]);
});

test('two markTenantLive calls at once: one writes the record, the other reports it (ADR 0095)', async () => {
  const { folder, url, db } = await newCase();
  await migrate(db, finIn(folder));
  second = createDatabase({ url });
  const results = await Promise.all([markTenantLive(db, IDENTITY), markTenantLive(second, { ...IDENTITY, traceId: OTHER_TRACE_ID })]);
  expect(results.map(({ already }) => already).sort()).toEqual([false, true]);
  expect(new Set(results.map(({ since, traceId }) => `${since} ${traceId}`)).size).toBe(1);
});

test('markTenantLive refuses when the go-live record table is missing, so install or migrate runs first (ADR 0095)', async () => {
  const { folder, db } = await newCase();
  await migrate(db, finIn(folder));
  await db.execute(sql`DROP TABLE sys.go_live`);
  await expect(markTenantLive(db, IDENTITY)).rejects.toThrow(NO_GO_LIVE_TABLE);
});

test.each([
  ['UPDATE', sql`UPDATE sys.go_live SET trace_id = trace_id`],
  ['DELETE', sql`DELETE FROM sys.go_live`],
  ['TRUNCATE', sql`TRUNCATE sys.go_live`],
])('%s on the go-live record is refused, even for its owner (ADR 0095)', async (_label, statement) => {
  const { folder, db } = await newCase();
  await migrate(db, finIn(folder));
  await markTenantLive(db, IDENTITY);
  const refused = db.execute(statement);
  await expect(refused).rejects.toBeInstanceOf(DatabaseQueryError);
  await expect(refused).rejects.toMatchObject({ code: '42501' });
  expect(await db.query(sql`SELECT trace_id AS value FROM sys.go_live`, parseValue)).toEqual([IDENTITY.traceId]);
});
