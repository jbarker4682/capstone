import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createTestDatabase, type TestDatabase } from 'tools-test-isolated/postgres';
import {
  createDatabase,
  DatabaseConfigError,
  DatabaseConnectionError,
  DatabaseQueryError,
  sql,
  type Database,
} from '../../src/index.ts';
import { parseValue } from './support/sample-table.ts';

let testDatabase: TestDatabase;
// Counts other pools' connections through pg_stat_activity
let observer: Database;

beforeAll(async () => {
  testDatabase = await createTestDatabase();
  observer = createDatabase({ url: testDatabase.url });
});

afterAll(async () => {
  await observer.close();
  await testDatabase.drop();
});

/** The test URL with an application name, so pg_stat_activity can tell this pool's connections apart. */
function urlFor(applicationName: string): string {
  const url = new URL(testDatabase.url);
  url.searchParams.set('application_name', applicationName);
  return url.href;
}

async function connectionsOf(applicationName: string): Promise<unknown[]> {
  return observer.query(
    sql`SELECT count(*)::int AS value FROM pg_stat_activity WHERE application_name = ${applicationName}`,
    parseValue,
  );
}

async function rejectionOf(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('expected the promise to reject');
}

test('20 concurrent queries all resolve on a pool of at most 2 connections', async () => {
  const db = createDatabase({ url: urlFor('pool_limit'), maxConnections: 2 });
  const results = await Promise.all(
    Array.from({ length: 20 }, (_, index) => db.query(sql`SELECT ${index}::int AS value, pg_sleep(0.05)`, parseValue)),
  );
  expect(results.flat()).toEqual(Array.from({ length: 20 }, (_, index) => index));
  const [connections] = await connectionsOf('pool_limit');
  expect(connections).toBeGreaterThan(0);
  expect(connections).toBeLessThanOrEqual(2);
  await db.close();
});

test('close resolves and leaves no connections open', async () => {
  const db = createDatabase({ url: urlFor('pool_close') });
  await db.execute(sql`SELECT 1`);
  expect(await connectionsOf('pool_close')).toEqual([1]);
  await db.close();
  await vi.waitFor(async () => {
    expect(await connectionsOf('pool_close')).toEqual([0]);
  });
});

test.each([
  ['empty', ''],
  ['malformed', 'postgres//localhost/app'],
])('an %s url throws DatabaseConfigError before any connection', (_label, url) => {
  let error: unknown;
  try {
    createDatabase({ url });
  } catch (thrown) {
    error = thrown;
  }
  expect(error).toBeInstanceOf(DatabaseConfigError);
  expect(error).toMatchObject({ setting: 'url' });
});

test('an unreachable database rejects with DatabaseConnectionError in time, without the password', async () => {
  const db = createDatabase({ url: 'postgres://app:p%40ss%2Fword@127.0.0.1:1/app', connectTimeoutMs: 1000 });
  const started = Date.now();
  const error = await rejectionOf(db.execute(sql`SELECT 1`));
  expect(Date.now() - started).toBeLessThan(3000);
  expect(error).toBeInstanceOf(DatabaseConnectionError);
  expect(String(error)).not.toContain('p@ss/word');
  expect(String(error)).not.toContain('p%40ss%2Fword');
  await db.close();
});

test('a query error message does not contain the password', async () => {
  const password = decodeURIComponent(new URL(testDatabase.url).password);
  const error = await rejectionOf(observer.execute(sql`SELEC 1`));
  expect(error).toBeInstanceOf(DatabaseQueryError);
  expect(String(error)).not.toContain(password);
});

test('a password file connects with a url that holds no password, and errors never show it', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'password-file-'));
  try {
    const url = new URL(testDatabase.url);
    const password = decodeURIComponent(url.password);
    url.password = '';
    const passwordFile = join(folder, 'password');
    await writeFile(passwordFile, `${password}\n`, { mode: 0o600 });
    const db = createDatabase({ url: url.href, passwordFile });
    expect(await db.query(sql`SELECT 1 AS value`, parseValue)).toEqual([1]);
    const error = await rejectionOf(db.execute(sql`SELEC 1`));
    expect(error).toBeInstanceOf(DatabaseQueryError);
    expect(String(error)).not.toContain(password);
    await db.close();
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

test('a read-only pool reads but refuses a write, inside a transaction too', async () => {
  await observer.execute(sql`CREATE TABLE IF NOT EXISTS read_only_probe (id int)`);
  const db = createDatabase({ url: testDatabase.url, readOnly: true });
  expect(await db.query(sql`SELECT count(*)::int AS value FROM read_only_probe`, parseValue)).toEqual([0]);
  // 25006 is PostgreSQL's read_only_sql_transaction
  expect(await rejectionOf(db.execute(sql`INSERT INTO read_only_probe VALUES (1)`))).toMatchObject({ code: '25006' });
  const inTransaction = db.transaction((tx) => tx.execute(sql`INSERT INTO read_only_probe VALUES (2)`));
  expect(await rejectionOf(inTransaction)).toMatchObject({ code: '25006' });
  expect(await observer.query(sql`SELECT count(*)::int AS value FROM read_only_probe`, parseValue)).toEqual([0]);
  await db.close();
});

test('a connection dropped mid-query rejects, and the next query succeeds', async () => {
  const db = createDatabase({ url: urlFor('pool_drop'), maxConnections: 1 });
  const sleeping = rejectionOf(db.execute(sql`SELECT pg_sleep(30)`));
  await vi.waitFor(async () => {
    const terminated = await observer.query(
      sql`SELECT count(pg_terminate_backend(pid))::int AS value FROM pg_stat_activity
          WHERE application_name = ${'pool_drop'} AND query LIKE ${'%pg_sleep%'}`,
      parseValue,
    );
    expect(terminated).toEqual([1]);
  });
  const error = await sleeping;
  expect(error instanceof DatabaseQueryError || error instanceof DatabaseConnectionError).toBe(true);
  expect(await db.query(sql`SELECT 1 AS value`, parseValue)).toEqual([1]);
  await db.close();
});
