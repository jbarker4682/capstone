import { createTestDatabase, type TestDatabase } from 'tools-test-isolated/postgres';
import { createDatabase, json, sql, type Database } from '../../src/index.ts';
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

test('a query inside the document returns only the matching records', async () => {
  const documents = [
    { kind: 'filter-match', detail: { nested: { depth: 2 } }, list: [1, 'two', { three: 3 }] },
    { kind: 'filter-other' },
    { kind: 'filter-match', detail: {}, list: [] },
  ];
  for (const [index, document] of documents.entries()) {
    await db.execute(sql`INSERT INTO sample_records (name, document) VALUES (${`filter-${index}`}, ${json(document)})`);
  }
  const matches = await db.query(
    sql`SELECT * FROM sample_records WHERE document->>'kind' = ${'filter-match'} ORDER BY name`,
    parseSampleRecord,
  );
  expect(matches.map((record) => record.document)).toEqual([documents[0], documents[2]]);
});

test('an array passed through json() is stored as a JSON array', async () => {
  await db.execute(sql`INSERT INTO sample_records (name, document) VALUES (${'array'}, ${json([1, 2, 3])})`);
  const types = await db.query(
    sql`SELECT jsonb_typeof(document) AS value FROM sample_records WHERE name = ${'array'}`,
    parseValue,
  );
  expect(types).toEqual(['array']);
});

test('a value json() cannot serialize is rejected before the query, and nothing is stored', async () => {
  expect(() => sql`INSERT INTO sample_records (name, document) VALUES (${'bad-json'}, ${json({ a: 1n })})`).toThrow(
    TypeError,
  );
  const count = await db.query(
    sql`SELECT count(*)::int AS value FROM sample_records WHERE name = ${'bad-json'}`,
    parseValue,
  );
  expect(count).toEqual([0]);
});
