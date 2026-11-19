import { getTableName } from 'drizzle-orm';
import { LOCAL_USER_ID, NotFoundError } from 'platform-shared-iam-data';
import { sql, type Queryable } from 'platform-shared-postgres';
import { addExpense, expenses, listDataset, softDeleteExpense, updateExpense } from '../../src/index.ts';
import { as as asLogin, finTestTenant, type FinTestTenant } from './fin-test-tenant.ts';

const options = { timeZone: 'America/New_York', now: new Date('2026-11-04T15:00:00Z') };
const lunch = { spentOn: '2026-11-03', description: ' Team lunch ', categoryId: 'Food', amount: '12.50' };

let fin: FinTestTenant;
let OTHER_USER: string;

// Every command here runs on the writer login
function as<T>(userId: string, work: (tx: Queryable) => Promise<T>): Promise<T> {
  return asLogin(fin.writer, userId, work);
}

const add = (userId = LOCAL_USER_ID) => as(userId, (tx) => addExpense(tx, lunch, options));
const listedRefs = (userId = LOCAL_USER_ID) =>
  as(userId, (tx) => listDataset(tx, { dataset: 'expenses', filters: [], sort: [], page: { size: 200, after: null } })).then((result) =>
    result.rows.map((row) => row.ref),
  );

beforeAll(async () => {
  fin = await finTestTenant();
  OTHER_USER = fin.otherUser;
});

afterAll(() => fin.close());

test('adds an expense and returns the stored row, references by value, the description as given', async () => {
  const row = await add();
  expect(row.ref).toMatch(/^[A-Za-z0-9_-]+$/);
  expect(row.values).toMatchObject({
    spentOn: '2026-11-03',
    description: ' Team lunch ',
    categoryId: 'Food',
    amount: '12.50',
    createdByUserId: 'Local developer',
    updatedAt: null,
    deletedAt: null,
  });
});

test('updates only the given values and records who changed them', async () => {
  const { ref } = await add();
  const row = await as(LOCAL_USER_ID, (tx) => updateExpense(tx, ref, { categoryId: 'Transport' }, options));
  expect(row.ref).toBe(ref);
  expect(row.values).toMatchObject({ categoryId: 'Transport', amount: '12.50', updatedByUserId: 'Local developer' });
  expect(row.values['updatedAt']).toEqual(expect.any(String));
});

test("another user's expense is not found, and stays unchanged", async () => {
  const { ref } = await add(OTHER_USER);
  await expect(as(LOCAL_USER_ID, (tx) => updateExpense(tx, ref, { amount: '1.00' }, options))).rejects.toThrow(NotFoundError);
  await expect(as(LOCAL_USER_ID, (tx) => softDeleteExpense(tx, ref))).rejects.toThrow(NotFoundError);
  expect(await listedRefs(OTHER_USER)).toContain(ref);
});

test('a soft-deleted expense leaves the list and cannot be updated or deleted again', async () => {
  const { ref } = await add();
  await as(LOCAL_USER_ID, (tx) => softDeleteExpense(tx, ref));
  expect(await listedRefs()).not.toContain(ref);
  await expect(as(LOCAL_USER_ID, (tx) => updateExpense(tx, ref, { amount: '1.00' }, options))).rejects.toThrow(NotFoundError);
  await expect(as(LOCAL_USER_ID, (tx) => softDeleteExpense(tx, ref))).rejects.toThrow(NotFoundError);
});

test('the database refuses a date after today past every command, naming the rule (T038)', async () => {
  // The writer's context names no time zone, so today is UTC's, by the clock the trigger reads; the insert skips the
  // commands and their checks, as any SQL straight to the table would
  const refused = await as(LOCAL_USER_ID, (tx) =>
    tx.execute(sql`INSERT INTO fin.expenses (spent_on, description, category_id, amount) VALUES ((now() AT TIME ZONE 'UTC')::date + 1, 'Tomorrow', 'food', 1)`),
  ).then(
    () => undefined,
    (error: unknown) => error,
  );
  expect(refused).toMatchObject({ code: '23514', constraint: `${getTableName(expenses)}_${expenses.spentOn.name}_max_date` });
});

test('an unknown expense is not found', async () => {
  const unknown = Buffer.from('999999999').toString('base64url');
  await expect(as(LOCAL_USER_ID, (tx) => updateExpense(tx, unknown, { amount: '1.00' }, options))).rejects.toThrow(NotFoundError);
  await expect(as(LOCAL_USER_ID, (tx) => softDeleteExpense(tx, unknown))).rejects.toThrow(NotFoundError);
});
