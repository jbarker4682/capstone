import { createTestDatabase, type TestDatabase } from 'tools-test-isolated/postgres';
import {
  createDatabase,
  DatabaseConnectionError,
  DatabaseQueryError,
  sql,
  type Database,
} from '../../src/index.ts';
import { createSampleTable, parseValue } from './support/sample-table.ts';

let testDatabase: TestDatabase;
let db: Database;

beforeAll(async () => {
  testDatabase = await createTestDatabase();
  db = createDatabase({ url: testDatabase.url });
  await createSampleTable(db);
});

afterAll(async () => {
  await db.close();
  await testDatabase.drop();
});

async function countNames(...names: string[]): Promise<unknown[]> {
  return db.query(sql`SELECT count(*)::int AS value FROM sample_records WHERE name = ANY(${names})`, parseValue);
}

test('when the second write fails, neither write is kept and the error reaches the caller', async () => {
  await db.execute(sql`INSERT INTO sample_records (name) VALUES (${'rollback-taken'})`);
  const transaction = db.transaction(async (tx) => {
    await tx.execute(sql`INSERT INTO sample_records (name) VALUES (${'rollback-first'})`);
    await tx.execute(sql`INSERT INTO sample_records (name) VALUES (${'rollback-taken'})`);
  });
  await expect(transaction).rejects.toBeInstanceOf(DatabaseQueryError);
  expect(await countNames('rollback-first')).toEqual([0]);
  expect(await countNames('rollback-taken')).toEqual([1]);
});

test('a transaction that succeeds keeps both writes', async () => {
  const result = await db.transaction(async (tx) => {
    await tx.execute(sql`INSERT INTO sample_records (name) VALUES (${'commit-first'})`);
    await tx.execute(sql`INSERT INTO sample_records (name) VALUES (${'commit-second'})`);
    return 'done';
  });
  expect(result).toBe('done');
  expect(await countNames('commit-first', 'commit-second')).toEqual([2]);
});

test('a transaction whose work caught a failed statement rejects, and nothing is saved', async () => {
  await db.execute(sql`INSERT INTO sample_records (name) VALUES (${'aborted-taken'})`);
  const transaction = db.transaction(async (tx) => {
    await tx.execute(sql`INSERT INTO sample_records (name) VALUES (${'aborted-first'})`);
    await tx.execute(sql`INSERT INTO sample_records (name) VALUES (${'aborted-taken'})`).catch(() => undefined);
  });
  await expect(transaction).rejects.toBeInstanceOf(DatabaseQueryError);
  expect(await countNames('aborted-first')).toEqual([0]);
});

test('a connection lost while work awaits something else rejects the transaction, and the next query succeeds', async () => {
  const url = new URL(testDatabase.url);
  url.searchParams.set('application_name', 'tx_drop');
  const dropping = createDatabase({ url: url.href, maxConnections: 1 });
  let release: () => void = () => undefined;
  const waiting = new Promise<void>((resolve) => {
    release = resolve;
  });
  const transaction = dropping.transaction(async (tx) => {
    await tx.execute(sql`INSERT INTO sample_records (name) VALUES (${'dropped-first'})`);
    // Not a query: the connection is lost while nothing is listening on it but the transaction
    await waiting;
  });
  const settled = transaction.then(
    () => undefined,
    (error: unknown) => error,
  );
  await vi.waitFor(async () => {
    const terminated = await db.query(
      sql`SELECT count(pg_terminate_backend(pid))::int AS value FROM pg_stat_activity WHERE application_name = ${'tx_drop'}`,
      parseValue,
    );
    expect(terminated).toEqual([1]);
  });
  // Give the client time to see the connection close before work resumes
  await vi.waitFor(async () => {
    const remaining = await db.query(
      sql`SELECT count(*)::int AS value FROM pg_stat_activity WHERE application_name = ${'tx_drop'}`,
      parseValue,
    );
    expect(remaining).toEqual([0]);
  });
  release();
  const error = await settled;
  expect(error instanceof DatabaseConnectionError || error instanceof DatabaseQueryError).toBe(true);
  expect(await countNames('dropped-first')).toEqual([0]);
  expect(await dropping.query(sql`SELECT 1 AS value`, parseValue)).toEqual([1]);
  await dropping.close();
});
