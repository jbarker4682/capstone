import { createHash } from 'node:crypto';
import { cp, mkdtemp, readFile, rm, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createTestDatabase, type TestDatabase } from 'tools-test-isolated/postgres';
import { createDatabase, migrate, MigrationError, sql, type Database } from '../../src/index.ts';
import { parseValue } from './support/sample-table.ts';

const FIXTURES = fileURLToPath(new URL('./fixtures/migrations/', import.meta.url));
const SAMPLE = '0001_create_sample_records.sql';

interface Case {
  folder: string;
  db: Database;
}

let testDatabase: TestDatabase | undefined;
let current: Case | undefined;

// Each case gets its own folder and database, so no case sees another's files or history (critique R1-C1)
async function newCase(): Promise<Case> {
  const folder = await mkdtemp(join(tmpdir(), 'migrations-'));
  await cp(FIXTURES, folder, { recursive: true });
  testDatabase = await createTestDatabase();
  current = { folder, db: createDatabase({ url: testDatabase.url }) };
  return current;
}

afterEach(async () => {
  await current?.db.close();
  await testDatabase?.drop();
  if (current) await rm(current.folder, { recursive: true, force: true });
  current = undefined;
  testDatabase = undefined;
});

async function tableExists(db: Database, table: string): Promise<unknown[]> {
  return db.query(sql`SELECT to_regclass(${table}) IS NOT NULL AS value`, parseValue);
}

async function recordedVersions(db: Database): Promise<unknown[]> {
  return db.query(sql`SELECT version AS value FROM schema_migrations ORDER BY version`, parseValue);
}

async function migrationError(promise: Promise<unknown>): Promise<MigrationError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof MigrationError) return error;
    throw error;
  }
  throw new Error('expected migrate to reject');
}

test('an empty database gets every migration, in order, each recorded', async () => {
  const { folder, db } = await newCase();
  expect(await migrate(db, { folder })).toEqual({ applied: [SAMPLE] });
  expect(await tableExists(db, 'sample_records')).toEqual([true]);
  const checksum = createHash('sha256')
    .update(await readFile(join(folder, SAMPLE), 'utf8'))
    .digest('hex');
  expect(await db.query(sql`SELECT checksum AS value FROM schema_migrations`, parseValue)).toEqual([checksum]);
});

test('a second run changes nothing and reports nothing applied', async () => {
  const { folder, db } = await newCase();
  await migrate(db, { folder });
  expect(await migrate(db, { folder })).toEqual({ applied: [] });
  expect(await recordedVersions(db)).toEqual([1]);
});

test('a failing migration leaves none of its changes and is not recorded; earlier ones stay', async () => {
  const { folder, db } = await newCase();
  await writeFile(join(folder, '0002_good.sql'), 'CREATE TABLE good_table (id integer);');
  await writeFile(join(folder, '0003_bad.sql'), 'CREATE TABLE bad_table (id integer);\nSELECT 1 / 0;');
  const error = await migrationError(migrate(db, { folder }));
  expect(error.migration).toBe('0003_bad.sql');
  expect(error.message).toContain('division by zero');
  expect(await tableExists(db, 'good_table')).toEqual([true]);
  expect(await tableExists(db, 'bad_table')).toEqual([false]);
  expect(await recordedVersions(db)).toEqual([1, 2]);
});

test('a recorded migration missing from the folder stops the run before anything is applied', async () => {
  const { folder, db } = await newCase();
  await migrate(db, { folder });
  await unlink(join(folder, SAMPLE));
  await writeFile(join(folder, '0002_next.sql'), 'CREATE TABLE next_table (id integer);');
  expect((await migrationError(migrate(db, { folder }))).migration).toBe(SAMPLE);
  expect(await tableExists(db, 'next_table')).toEqual([false]);
});

test('an applied migration whose content changed stops the run before anything is applied', async () => {
  const { folder, db } = await newCase();
  await migrate(db, { folder });
  await writeFile(join(folder, SAMPLE), 'CREATE TABLE changed_table (id integer);');
  await writeFile(join(folder, '0002_next.sql'), 'CREATE TABLE next_table (id integer);');
  expect((await migrationError(migrate(db, { folder }))).migration).toBe(SAMPLE);
  expect(await tableExists(db, 'next_table')).toEqual([false]);
  expect(await recordedVersions(db)).toEqual([1]);
});

test('a migration older than one already applied stops the run (critique R1-C3)', async () => {
  const { folder, db } = await newCase();
  await writeFile(join(folder, '0003_later.sql'), 'CREATE TABLE later_table (id integer);');
  await migrate(db, { folder });
  await writeFile(join(folder, '0002_late.sql'), 'CREATE TABLE late_table (id integer);');
  expect((await migrationError(migrate(db, { folder }))).migration).toBe('0002_late.sql');
  expect(await tableExists(db, 'late_table')).toEqual([false]);
});
