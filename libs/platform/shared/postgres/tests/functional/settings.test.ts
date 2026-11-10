import { createTestDatabase, type TestDatabase } from 'tools-test-isolated/postgres';
import { createDatabase, setSettings, sql, withSettings, type Database } from '../../src/index.ts';
import { parseValue } from './support/sample-table.ts';

let testDatabase: TestDatabase;
// One connection, so every transaction below reuses the same pooled connection
let db: Database;

beforeAll(async () => {
  testDatabase = await createTestDatabase();
  db = createDatabase({ url: testDatabase.url, maxConnections: 1 });
});

afterAll(async () => {
  await db.close();
  await testDatabase.drop();
});

const userSetting = sql`SELECT current_setting('ctx.user_id', true) AS value`;

test('settings apply inside the unit of work', async () => {
  const seen = await withSettings(db, { 'ctx.user_id': 'user-a', 'ctx.trace_id': 'trace-a' }, (tx) =>
    tx.query(sql`SELECT current_setting('ctx.user_id') || ' ' || current_setting('ctx.trace_id') AS value`, parseValue),
  );
  expect(seen).toEqual(['user-a trace-a']);
});

test('setSettings applies every setting inside an open transaction, values passed as given', async () => {
  const value = "it's; -- not SQL";
  const seen = await db.transaction(async (tx) => {
    await setSettings(tx, { 'ctx.user_id': value, 'ctx.app_id': 'app-a', 'ctx.trace_id': 'trace-a' });
    return tx.query(
      sql`SELECT current_setting('ctx.user_id') || ' ' || current_setting('ctx.app_id') || ' ' || current_setting('ctx.trace_id') AS value`,
      parseValue,
    );
  });
  expect(seen).toEqual([`${value} app-a trace-a`]);
  await expect(db.transaction((tx) => setSettings(tx, { 'ctx.User': 'x' }))).rejects.toThrow(TypeError);
});

test('settings never survive into the next use of the pooled connection, after a commit or a rollback', async () => {
  await withSettings(db, { 'ctx.user_id': 'committed' }, (tx) => tx.execute(sql`SELECT 1`));
  expect(await db.query(userSetting, parseValue)).not.toEqual(['committed']);
  await expect(
    withSettings(db, { 'ctx.user_id': 'rolled-back' }, async () => {
      throw new Error('work failed');
    }),
  ).rejects.toThrow('work failed');
  expect(await db.query(userSetting, parseValue)).not.toEqual(['rolled-back']);
  expect(await db.transaction((tx) => tx.query(userSetting, parseValue))).not.toEqual(['rolled-back']);
});
