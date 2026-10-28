import { createTestDatabase, type TestDatabase } from 'tools-test-isolated/postgres';
import { createDatabase, DatabaseQueryError, json, sql, type Database } from '../../src/index.ts';
import { createSampleTable, parseSampleRecord, parseValue } from './support/sample-table.ts';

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

test('a record read back by its key equals what was written', async () => {
  const document = { kind: 'note', tags: ['a', 'b'] };
  const [written] = await db.query(
    sql`INSERT INTO sample_records (name, document) VALUES (${'read-back'}, ${json(document)}) RETURNING *`,
    parseSampleRecord,
  );
  const read = await db.query(sql`SELECT * FROM sample_records WHERE id = ${written?.id}`, parseSampleRecord);
  expect(read).toEqual([written]);
  expect(read[0]).toMatchObject({ name: 'read-back', document });
});

test('a value containing SQL is stored as data and runs nothing', async () => {
  const name = "'); DROP TABLE sample_records; --";
  await db.execute(sql`INSERT INTO sample_records (name) VALUES (${name})`);
  const read = await db.query(sql`SELECT * FROM sample_records WHERE name = ${name}`, parseSampleRecord);
  expect(read.map((record) => record.name)).toEqual([name]);
  const tables = await db.query(
    sql`SELECT count(*)::int AS value FROM pg_tables WHERE tablename = ${'sample_records'}`,
    parseValue,
  );
  expect(tables).toEqual([1]);
});

test('a duplicate key names the constraint, and the connection stays usable', async () => {
  await db.execute(sql`INSERT INTO sample_records (name) VALUES (${'duplicate'})`);
  const insertAgain = db.execute(sql`INSERT INTO sample_records (name) VALUES (${'duplicate'})`);
  await expect(insertAgain).rejects.toBeInstanceOf(DatabaseQueryError);
  await expect(insertAgain).rejects.toMatchObject({ code: '23505', constraint: 'sample_records_name_key' });
  const count = await db.query(
    sql`SELECT count(*)::int AS value FROM sample_records WHERE name = ${'duplicate'}`,
    parseValue,
  );
  expect(count).toEqual([1]);
});
