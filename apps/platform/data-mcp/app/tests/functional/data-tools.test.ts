import { randomUUID } from 'node:crypto';
import { finDatasets } from 'platform-shared-fin-data';
import { LOCAL_USER_ID } from 'platform-shared-iam-data';
import { createLogger } from 'platform-shared-logging';
import { datasetMetadata, rowsResult, summaryResult, toolResult, type ToolResult } from 'runtime-agnostic-shared-data-contracts';
import { captureLogLines } from 'tools-observability';
import { z } from 'zod';
import { dataMcpTenant, type DataMcpTenant, type SeededExpense } from './data-mcp-tenant.ts';

const LIMIT = 3;

const EXPENSES = (otherUser: string): SeededExpense[] => [
  { userId: LOCAL_USER_ID, spentOn: '2026-10-05', description: 'Groceries', categoryId: 'food', amount: '10.10' },
  { userId: LOCAL_USER_ID, spentOn: '2026-10-06', description: 'Bus pass', categoryId: 'transport', amount: '20.20' },
  { userId: LOCAL_USER_ID, spentOn: '2026-10-07', description: 'Groceries again', categoryId: 'food', amount: '5.05' },
  { userId: LOCAL_USER_ID, spentOn: '2026-10-08', description: 'Lunch', categoryId: 'food', amount: '12.00' },
  { userId: LOCAL_USER_ID, spentOn: '2026-10-09', description: 'Cinema', categoryId: 'other', amount: '9.50' },
  { userId: otherUser, spentOn: '2026-10-05', description: 'Groceries for B', categoryId: 'food', amount: '99.99' },
];

let mcp: DataMcpTenant;
let seeded: SeededExpense[];
const logs = captureLogLines();

beforeAll(async () => {
  mcp = await dataMcpTenant({ tableRowLimit: LIMIT, expenses: EXPENSES, logger: createLogger({ name: 'test', level: 'info', stream: logs.stream }) });
  seeded = EXPENSES(mcp.otherUser);
});

const TRACE_ID = /^[0-9a-f]{32}$/;

afterAll(() => mcp.close());

const page = (size: number) => ({ dataset: 'expenses', filters: [], sort: [{ column: 'spentOn', direction: 'asc' }], page: { size, after: null } });
const of = (userId: string) => seeded.filter((expense) => expense.userId === userId);
// Cents as integers, so the expected total is exact
const cents = (amount: string) => Math.round(Number(amount) * 100);

test('lists exactly the three read tools of the contract, and no write tool', async () => {
  const client = await mcp.client(LOCAL_USER_ID);
  const { tools } = await client.listTools();
  expect(tools.map((tool) => tool.name).sort()).toEqual(['aggregate_dataset', 'describe_datasets', 'query_dataset']);
});

test('describe_datasets returns each fin dataset as published metadata: its columns and its actions', async () => {
  const client = await mcp.client(LOCAL_USER_ID);
  const result = await client.callTool({ name: 'describe_datasets', arguments: {} });
  const { datasets } = z.strictObject({ datasets: z.record(z.string(), datasetMetadata) }).parse(result.structuredContent);
  expect(datasets).toEqual(JSON.parse(JSON.stringify(finDatasets)));
  expect(datasets['expenses']?.actions).toEqual(finDatasets['expenses']?.actions);
});

// The one text block of a reply: all the model reads of it
const modelText = (content: unknown): string => z.tuple([z.object({ type: z.literal('text'), text: z.string() })]).parse(content)[0].text;

// Every text column's value in a result, the kind of value a stored instruction would be
function textValues(result: ToolResult): string[] {
  const keys = new Set(result.columns.filter((column) => column.type === 'text').map((column) => column.key));
  return result.rows.flatMap((row) => Object.entries(row.values).flatMap(([key, value]) => (keys.has(key) && typeof value === 'string' ? [value] : [])));
}

test.each([
  ['query_dataset', page(LIMIT)],
  ['aggregate_dataset', { ...page(LIMIT), sort: [], groupBy: [{ column: 'categoryId' }], measures: [{ column: 'amount', fn: 'sum' }] }],
])('%s gives the model the result shape and counts, never a row value (threat-model.md 9)', async (name, args) => {
  const client = await mcp.client(LOCAL_USER_ID);
  const reply = await client.callTool({ name, arguments: args });
  const result = toolResult.parse(reply.structuredContent);
  const text = modelText(reply.content);
  // The fields contracts/mcp-server.md names for the model-facing content
  expect(JSON.parse(text)).toEqual({
    resultId: result.resultId,
    kind: result.kind,
    dataset: result.query.dataset,
    columns: result.columns.map(({ key, type }) => ({ key, type })),
    rowCount: result.rows.length,
    totalRows: result.totalRows,
    asOf: result.asOf,
  });
  const values = textValues(result);
  expect(values.length).toBeGreaterThan(0);
  for (const value of values) {expect(text).not.toContain(value);}
});

test('query_dataset reads only the signed user\'s rows, each with a ref, capped at the row limit', async () => {
  const mine = of(LOCAL_USER_ID);
  const client = await mcp.client(LOCAL_USER_ID);
  const result = rowsResult.parse((await client.callTool({ name: 'query_dataset', arguments: page(50) })).structuredContent);
  expect(result.totalRows).toBe(mine.length);
  expect(result.rows).toHaveLength(LIMIT);
  expect(result.rows.map((row) => row.values['description'])).toEqual(mine.slice(0, LIMIT).map((expense) => expense.description));
  for (const row of result.rows) {expect(row.ref).not.toBe('');}
});

test('another signed user sees only their own rows', async () => {
  const theirs = of(mcp.otherUser);
  const client = await mcp.client(mcp.otherUser);
  const result = rowsResult.parse((await client.callTool({ name: 'query_dataset', arguments: page(LIMIT) })).structuredContent);
  expect(result.rows.map((row) => row.values['description'])).toEqual(theirs.map((expense) => expense.description));
});

test('aggregate_dataset totals the signed user\'s amounts', async () => {
  const mine = of(LOCAL_USER_ID);
  const client = await mcp.client(LOCAL_USER_ID);
  const query = { ...page(LIMIT), sort: [], measures: [{ column: 'amount', fn: 'sum' }, { column: 'amount', fn: 'count' }] };
  const result = summaryResult.parse((await client.callTool({ name: 'aggregate_dataset', arguments: query })).structuredContent);
  const measures = result.rows[0]?.measures ?? [];
  expect(cents(String(measures.find((measure) => measure.fn === 'sum')?.value))).toBe(mine.reduce((sum, expense) => sum + cents(expense.amount), 0));
  expect(measures.find((measure) => measure.fn === 'count')?.value).toBe(mine.length);
});

test('a query the metadata refuses comes back as a tool error naming what is allowed, and is logged by its reason', async () => {
  const client = await mcp.client(LOCAL_USER_ID);
  const result = await client.callTool({ name: 'query_dataset', arguments: { ...page(LIMIT), sort: [{ column: 'nope', direction: 'asc' }] } });
  expect(result.isError).toBe(true);
  expect(JSON.stringify(result.content)).toContain('expenses:');
  expect(logs.lines()).toContainEqual(
    expect.objectContaining({ message: 'data tool refused', traceId: expect.stringMatching(TRACE_ID), errorName: 'QueryRefusedError', errorCode: 'unknown-column' }),
  );
});

test('a read for a user who is not in iam.users fails as a tool error, logged as a request context error (FR-020)', async () => {
  const client = await mcp.client(randomUUID());
  const result = await client.callTool({ name: 'query_dataset', arguments: page(LIMIT) });
  expect(result).toMatchObject({ isError: true, content: [{ type: 'text', text: 'the data query failed' }] });
  expect(logs.lines()).toContainEqual(
    expect.objectContaining({ message: 'data tool failed', traceId: expect.stringMatching(TRACE_ID), errorName: 'RequestContextError', errorCode: null }),
  );
});
