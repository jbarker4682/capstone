import { inSpan, SpanStatusCode } from 'platform-shared-tracing';
import { captureSpans, type SpanCapture } from 'tools-observability';
import { createTestDatabase, type TestDatabase } from 'tools-test-isolated/postgres';
import { createDatabase, sql, type Database } from '../../src/index.ts';
import { parseValue } from './support/sample-table.ts';

let testDatabase: TestDatabase;
let db: Database;
let capture: SpanCapture;

beforeAll(async () => {
  testDatabase = await createTestDatabase();
  db = createDatabase({ url: testDatabase.url });
  capture = captureSpans();
});

afterAll(async () => {
  await capture.stop();
  await db.close();
  await testDatabase.drop();
});

beforeEach(() => {
  capture.reset();
});

function spansNamed(name: string) {
  return capture.spans().filter((span) => span.name === name);
}

test('a query is a db.query client span under the active span (spec 013 FR-017)', async () => {
  const root = await inSpan('root', {}, async (span) => {
    await db.query(sql`SELECT 1 AS value`, parseValue);
    return span;
  });

  const [query] = spansNamed('db.query');
  expect(query?.spanContext().traceId).toBe(root.traceId);
  expect(query?.parentSpanContext?.spanId).toBe(root.spanId);
  expect(query?.attributes).toEqual({ 'db.system.name': 'postgresql' });
});

test("a transaction is a db.transaction span holding its statements' spans", async () => {
  await db.transaction(async (tx) => {
    await tx.query(sql`SELECT 1 AS value`, parseValue);
  });

  const [transaction] = spansNamed('db.transaction');
  const queries = spansNamed('db.query');
  expect(transaction).toBeDefined();
  expect(queries.length).toBeGreaterThan(0);
  for (const query of queries) {expect(query.parentSpanContext?.spanId).toBe(transaction?.spanContext().spanId);}
});

test('a failing statement ends its span with ERROR and its SQLSTATE, never the message', async () => {
  await expect(db.execute(sql`SELECT 1 / 0`)).rejects.toThrow();

  const [query] = spansNamed('db.query');
  expect(query?.status).toEqual({ code: SpanStatusCode.ERROR });
  expect(query?.attributes).toEqual({ 'db.system.name': 'postgresql', 'error.type': '22012' });
});
