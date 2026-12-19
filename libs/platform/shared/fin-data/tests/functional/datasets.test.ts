import { LOCAL_USER_ID } from 'platform-shared-iam-data';
import { sql } from 'platform-shared-postgres';
import type { RowsResult, SummaryResult } from 'runtime-agnostic-shared-data-contracts';
import { finDatasets, listDataset, summarizeDataset } from '../../src/index.ts';
import { as, finTestTenant, type FinTestTenant } from './fin-test-tenant.ts';

let fin: FinTestTenant;
let OTHER_USER: string;

const list = (query: object, userId = LOCAL_USER_ID): Promise<RowsResult> =>
  as(fin.reader, userId, (tx) => listDataset(tx, { dataset: 'expenses', filters: [], sort: [], page: { size: 200, after: null }, ...query }));
const summarize = (query: object): Promise<SummaryResult> =>
  as(fin.reader, LOCAL_USER_ID, (tx) =>
    summarizeDataset(tx, { dataset: 'expenses', filters: [], sort: [], page: { size: 200, after: null }, ...query }),
  );

async function addExpense(userId: string, spentOn: string, description: string, categoryId: string, amount: string): Promise<void> {
  await as(fin.writer, userId, (tx) =>
    tx.execute(sql`INSERT INTO fin.expenses (spent_on, description, category_id, amount) VALUES (${spentOn}, ${description}, ${categoryId}, ${amount})`),
  );
}

beforeAll(async () => {
  fin = await finTestTenant();
  OTHER_USER = fin.otherUser;
  await addExpense(LOCAL_USER_ID, '2026-10-05', 'Groceries', 'food', '0.10');
  await addExpense(LOCAL_USER_ID, '2026-10-06', 'Bus pass', 'transport', '0.20');
  await addExpense(LOCAL_USER_ID, '2026-10-07', 'Weekly groceries at Costco', 'food', '0.20');
  await addExpense(LOCAL_USER_ID, '2026-11-02', '50% off lunch', 'food', '12.00');
  for (let day = 1; day <= 7; day += 1) {await addExpense(LOCAL_USER_ID, `2026-09-0${day}`, `Item ${day}`, 'other', '1.00');}
  await addExpense(OTHER_USER, '2026-10-05', 'Groceries for B', 'food', '99.99');
});

afterAll(() => fin.close());

const descriptions = (result: RowsResult) => result.rows.map((row) => row.values['description']);

test('a row shows references by value and nothing but the visible columns', async () => {
  const result = await list({ filters: [{ column: 'description', op: 'eq', value: 'Groceries' }] });
  expect(result.rows).toHaveLength(1);
  expect(result.rows[0]?.values).toMatchObject({
    spentOn: '2026-10-05',
    description: 'Groceries',
    categoryId: 'Food',
    amount: '0.10',
    createdByUserId: 'Local developer',
    updatedAt: null,
  });
  const visible = (finDatasets['expenses']?.columns ?? []).map((column) => column.key).sort();
  expect(Object.keys(result.rows[0]?.values ?? {}).sort()).toEqual(visible);
  expect(result.columns.map((column) => column.key).sort()).toEqual(visible);
  for (const hidden of ['id', 'ownerUserId', 'createdByAppId', 'createdByDbRole', 'deletedAt', 'deletedByUserId']) {expect(visible).not.toContain(hidden);}
});

test('sums are exact decimals', async () => {
  const result = await summarize({
    filters: [{ column: 'spentOn', op: 'range', from: '2026-10-05', to: '2026-10-06' }],
    measures: [{ column: 'amount', fn: 'sum' }, { column: 'amount', fn: 'avg' }, { column: 'amount', fn: 'count' }],
  });
  expect(result.rows).toEqual([
    {
      ref: null,
      values: {},
      measures: [
        { column: 'amount', fn: 'sum', value: '0.30' },
        { column: 'amount', fn: 'avg', value: '0.15' },
        { column: 'amount', fn: 'count', value: 2 },
      ],
    },
  ]);
});

test('filters by a category value and by the created-by name, never by id', async () => {
  expect(descriptions(await list({ filters: [{ column: 'categoryId', op: 'eq', value: 'Food' }] })).sort()).toEqual([
    '50% off lunch',
    'Groceries',
    'Weekly groceries at Costco',
  ]);
  expect((await list({ filters: [{ column: 'createdByUserId', op: 'eq', value: 'Local developer' }] })).totalRows).toBe(11);
  expect((await list({ filters: [{ column: 'categoryId', op: 'eq', value: 'food' }] })).totalRows).toBe(0);
});

test('like matches a typo, also in one word of a longer description, and contains matches % literally', async () => {
  const like = async (column: string, value: string) => descriptions(await list({ filters: [{ column, op: 'like', value }] })).sort();
  expect(await like('description', 'Grocerys')).toEqual(['Groceries', 'Weekly groceries at Costco']);
  // #145's example: whole-string similarity scored it 0.24 against the longer description, under its 0.3 threshold
  expect(await like('description', 'grocries')).toEqual(['Groceries', 'Weekly groceries at Costco']);
  expect(await like('description', 'unmatchedword')).toEqual([]);
  expect(descriptions(await list({ filters: [{ column: 'description', op: 'contains', value: '50%' }] }))).toEqual(['50% off lunch']);
  expect(await like('categoryId', 'Fod')).toEqual(['50% off lunch', 'Groceries', 'Weekly groceries at Costco']);
});

test('groups by category and month, ordered by the group values', async () => {
  const result = await summarize({
    groupBy: [{ column: 'categoryId' }, { column: 'spentOn', part: 'month' }],
    measures: [{ column: 'amount', fn: 'sum' }, { column: 'amount', fn: 'count' }],
  });
  expect(result.rows.map((row) => [row.values['categoryId'], row.values['spentOn'], row.measures[0]?.value, row.measures[1]?.value])).toEqual([
    ['Food', '2026-10', '0.30', 2],
    ['Food', '2026-11', '12.00', 1],
    ['Other', '2026-09', '7.00', 7],
    ['Transport', '2026-10', '0.20', 1],
  ]);
  expect(result.totalRows).toBe(4);
  expect(result.columns.map((column) => [column.key, column.type])).toEqual([
    ['categoryId', 'text'],
    ['spentOn', 'date'],
    ['amount', 'decimal'],
  ]);
});

test('groups by ISO week, Monday to Sunday, labelled with the ISO year and week (#123)', async () => {
  const result = await summarize({
    groupBy: [{ column: 'spentOn', part: 'week' }],
    measures: [{ column: 'amount', fn: 'sum' }, { column: 'amount', fn: 'count' }],
  });
  // 2026-09-01 is a Tuesday: the 1st to the 6th share week 36, and Monday the 7th starts week 37
  expect(result.rows.map((row) => [row.values['spentOn'], row.measures[0]?.value, row.measures[1]?.value])).toEqual([
    ['2026-W36', '6.00', 6],
    ['2026-W37', '1.00', 1],
    ['2026-W41', '0.50', 3],
    ['2026-W45', '12.00', 1],
  ]);
});

test('a range includes its bounds unless one is marked exclusive (#123)', async () => {
  const between = async (exclusive: object) =>
    descriptions(await list({ filters: [{ column: 'spentOn', op: 'range', from: '2026-10-05', to: '2026-10-07', ...exclusive }] })).sort();
  expect(await between({})).toEqual(['Bus pass', 'Groceries', 'Weekly groceries at Costco']);
  expect(await between({ fromExclusive: true })).toEqual(['Bus pass', 'Weekly groceries at Costco']);
  expect(await between({ toExclusive: true })).toEqual(['Bus pass', 'Groceries']);
  expect(await between({ fromExclusive: true, toExclusive: true })).toEqual(['Bus pass']);
});

test('pages a summary sorted by a measure', async () => {
  const query = { groupBy: [{ column: 'categoryId' }], measures: [{ column: 'amount', fn: 'sum' }], sort: [{ measure: { column: 'amount', fn: 'sum' }, direction: 'desc' }] };
  const seen: unknown[] = [];
  let after: string | null = null;
  do {
    const page: SummaryResult = await summarize({ ...query, page: { size: 1, after } });
    seen.push(...page.rows.map((row) => [row.values['categoryId'], row.measures[0]?.value]));
    after = page.nextCursor;
  } while (after !== null);
  expect(seen).toEqual([
    ['Food', '12.30'],
    ['Other', '7.00'],
    ['Transport', '0.20'],
  ]);
});

test.each(['asc', 'desc'] as const)('pages across every row %s with no gaps or repeats', async (direction) => {
  const sort = [{ column: 'amount', direction }];
  const all = (await list({ sort })).rows.map((row) => row.ref);
  expect(all).toHaveLength(11);
  const paged: string[] = [];
  let after: string | null = null;
  do {
    const page: RowsResult = await list({ sort, page: { size: 4, after } });
    paged.push(...page.rows.map((row) => row.ref));
    after = page.nextCursor;
  } while (after !== null);
  expect(paged).toEqual(all);
  expect(new Set(paged).size).toBe(11);
});

test("each user sees only their own rows", async () => {
  expect(descriptions(await list({}, OTHER_USER))).toEqual(['Groceries for B']);
  expect(descriptions(await list({}))).not.toContain('Groceries for B');
});
