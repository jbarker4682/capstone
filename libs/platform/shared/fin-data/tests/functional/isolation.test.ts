import { getTableName, sql as drizzleSql, type SQL } from 'drizzle-orm';
import { getTableConfig, type PgTable } from 'drizzle-orm/pg-core';
import { appChanges, apps, LOCAL_USER_ID, NotFoundError, userChanges, userProfileChanges, userProfiles, users } from 'platform-shared-iam-data';
import { AUDIT_READER, DatabaseQueryError, run, sql, type Database, type SqlStatement } from 'platform-shared-postgres';
import { z } from 'zod';
import {
  addExpense,
  categories,
  categoryChanges,
  expenseChanges,
  expenses,
  FIN_READER,
  FIN_WRITER,
  listDataset,
  recordHistory,
  softDeleteExpense,
  updateExpense,
} from '../../src/index.ts';
import { as, finTestTenant, type FinTestTenant } from './fin-test-tenant.ts';

const options = { timeZone: 'America/New_York', now: new Date('2026-11-04T15:00:00Z') };
const lunch = { spentOn: '2026-11-03', description: 'Team lunch', categoryId: 'Food', amount: '12.50' };
const listQuery = { dataset: 'expenses', filters: [], sort: [], page: { size: 200, after: null } };

let fin: FinTestTenant;
let OTHER_USER: string;
/** Primary keys as text: A's live expense, A's soft-deleted one, and B's. */
let aLive: { ref: string; id: string };
let aDeleted: { ref: string; id: string };
let bLive: { ref: string; id: string };

const idOf = (ref: string) => Buffer.from(ref, 'base64url').toString('utf8');

async function add(userId: string): Promise<{ ref: string; id: string }> {
  const { ref } = await as(fin.writer, userId, (tx) => addExpense(tx, lunch, options));
  return { ref, id: idOf(ref) };
}

/** The database's refusal code; fails the test when the statement did not fail with a DatabaseQueryError. */
async function refusalCode(promise: Promise<unknown>): Promise<string | undefined> {
  const error: unknown = await promise.then(
    () => undefined,
    (thrown: unknown) => thrown,
  );
  if (!(error instanceof DatabaseQueryError)) {throw new Error('expected a DatabaseQueryError');}
  return error.code;
}

const storedRow = z.object({
  owner: z.string(),
  category: z.string(),
  amount: z.string(),
  created_by: z.string(),
  created_by_app: z.string(),
  deleted_at: z.string().nullable(),
  deleted_by: z.string().nullable(),
});

/** A row as stored, read through audit_rdr_grp, which sees every user's rows, soft-deleted ones included. */
async function stored(id: string): Promise<z.infer<typeof storedRow> | undefined> {
  const [row] = await fin.auditor.query(
    sql`SELECT owner_user_id::text AS owner, category_id AS category, amount::text AS amount,
      created_by_user_id::text AS created_by, created_by_app_id AS created_by_app,
      deleted_at::text AS deleted_at, deleted_by_user_id::text AS deleted_by
      FROM fin.expenses WHERE id = ${id}::bigint`,
    (raw) => storedRow.parse(raw),
  );
  return row;
}

const countRow = z.object({ n: z.number() });

async function expensesOf(userId: string): Promise<number> {
  const [row] = await fin.auditor.query(
    sql`SELECT count(*)::integer AS n FROM fin.expenses WHERE owner_user_id = ${userId}::uuid`,
    (raw) => countRow.parse(raw),
  );
  return row?.n ?? 0;
}

const ownerRow = z.object({ owner: z.string() });
const idRow = z.object({ id: z.string() });

beforeAll(async () => {
  fin = await finTestTenant();
  OTHER_USER = fin.otherUser;
  aLive = await add(LOCAL_USER_ID);
  aDeleted = await add(LOCAL_USER_ID);
  await as(fin.writer, LOCAL_USER_ID, (tx) => softDeleteExpense(tx, aDeleted.ref));
  bLive = await add(OTHER_USER);
});

afterAll(() => fin.close());

const serviceLogins = (): [string, Database][] => [
  [FIN_READER, fin.reader],
  [FIN_WRITER, fin.writer],
  [AUDIT_READER, fin.auditor],
];

describe('1: a query with no owner filter returns only the context user rows', () => {
  it.each([[FIN_READER], [FIN_WRITER]])('as %s', async (login) => {
    const db = login === FIN_READER ? fin.reader : fin.writer;
    const owners = await as(db, LOCAL_USER_ID, (tx) => tx.query(sql`SELECT owner_user_id::text AS owner FROM fin.expenses`, (raw) => ownerRow.parse(raw)));
    expect(owners.length).toBeGreaterThan(0);
    expect(new Set(owners.map((row) => row.owner))).toEqual(new Set([LOCAL_USER_ID]));
  });

  it('through listDataset', async () => {
    const result = await as(fin.reader, LOCAL_USER_ID, (tx) => listDataset(tx, listQuery));
    expect(result.rows.map((row) => row.ref)).toEqual([aLive.ref]);
  });
});

test('2: an expense owned by another user is refused in the context of A, and nothing is saved', async () => {
  const before = await expensesOf(OTHER_USER);
  const insert = sql`INSERT INTO fin.expenses (owner_user_id, spent_on, description, category_id, amount)
    VALUES (${OTHER_USER}::uuid, '2026-11-03', 'Planted', 'food', '1.00')`;
  expect(await refusalCode(as(fin.writer, LOCAL_USER_ID, (tx) => tx.execute(insert)))).toBe('42501');
  expect(await expensesOf(OTHER_USER)).toBe(before);
});

describe('3: writes beyond the grants of a login are refused', () => {
  const insert = sql`INSERT INTO fin.expenses (spent_on, description, category_id, amount) VALUES ('2026-11-03', 'x', 'food', '1.00')`;

  it(`${FIN_READER} insert`, async () => {
    expect(await refusalCode(as(fin.reader, LOCAL_USER_ID, (tx) => tx.execute(insert)))).toBe('42501');
  });

  it(`${FIN_READER} update`, async () => {
    const update = sql`UPDATE fin.expenses SET amount = '1.00' WHERE id = ${aLive.id}::bigint`;
    expect(await refusalCode(as(fin.reader, LOCAL_USER_ID, (tx) => tx.execute(update)))).toBe('42501');
  });

  it(`${FIN_WRITER} insert naming deleted_at (critique R6-C3)`, async () => {
    const named = sql`INSERT INTO fin.expenses (spent_on, description, category_id, amount, deleted_at)
      VALUES ('2026-11-03', 'x', 'food', '1.00', now())`;
    expect(await refusalCode(as(fin.writer, LOCAL_USER_ID, (tx) => tx.execute(named)))).toBe('42501');
  });
});

describe('4: no service login deletes from any table or changes a change record', () => {
  const tables: PgTable[] = [apps, appChanges, users, userChanges, userProfiles, userProfileChanges, categories, categoryChanges, expenses, expenseChanges];

  it.each([FIN_READER, FIN_WRITER, AUDIT_READER])('DELETE on every fin and iam table as %s', async (login) => {
    const db = serviceLogins().find(([each]) => each === login)?.[1];
    if (db === undefined) {throw new Error(`no login ${login}`);}
    for (const table of tables) {
      const code = await refusalCode(as(db, LOCAL_USER_ID, (tx) => run(tx, drizzleSql`DELETE FROM ${table}`, (row) => row)));
      expect([getTableName(table), code]).toEqual([getTableName(table), '42501']);
    }
  });

  it.each([FIN_READER, FIN_WRITER, AUDIT_READER])('UPDATE of a change record as %s', async (login) => {
    const db = serviceLogins().find(([each]) => each === login)?.[1];
    if (db === undefined) {throw new Error(`no login ${login}`);}
    const update = sql`UPDATE fin.expense_changes SET kind = 'created'`;
    expect(await refusalCode(as(db, LOCAL_USER_ID, (tx) => tx.execute(update)))).toBe('42501');
  });
});

// A service login is refused before any trigger runs: it holds no DELETE, so those refusals above are the privilege
// check's. The migrator owns the tables and holds every privilege, so only the refusal triggers stop it, and their
// message names the table, which no other refusal does
describe('the migrator, which owns the fin tables, is refused by their refusal triggers (#148)', () => {
  function refusedBy(op: string, target: PgTable): { code: string; message: string } {
    const { schema = 'public', name } = getTableConfig(target);
    return { code: '42501', message: `${op} on ${schema}.${name} is refused: rows are append-only` };
  }

  /** The rows of `target`, counted through audit_rdr_grp, which reads every user's rows. */
  async function auditedRows(target: PgTable): Promise<number> {
    const [row] = await run(fin.auditor, drizzleSql`SELECT count(*)::integer AS n FROM ${target}`, (raw) => countRow.parse(raw));
    if (row === undefined) {throw new Error('the count returned no row');}
    return row.n;
  }

  const forceRow = z.object({ force: z.boolean() });

  async function forcesRowSecurity(target: PgTable): Promise<boolean | undefined> {
    const { schema = 'public', name } = getTableConfig(target);
    const [row] = await run(
      fin.auditor,
      drizzleSql`SELECT c.relforcerowsecurity AS force FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = ${schema} AND c.relname = ${name}`,
      (raw) => forceRow.parse(raw),
    );
    return row?.force;
  }

  // A table without row-level security, and TRUNCATE, which row-level security does not filter, on a change table no
  // foreign key references, so a reference cannot refuse it first
  it.each<[string, string, PgTable, SQL]>([
    ['DELETE', getTableName(categories), categories, drizzleSql`DELETE FROM ${categories}`],
    ['TRUNCATE', getTableName(expenseChanges), expenseChanges, drizzleSql`TRUNCATE ${expenseChanges}`],
  ])('%s on %s, and the rows stay', async (op, _name, target, refused) => {
    const before = await auditedRows(target);
    expect(before).toBeGreaterThan(0);
    await expect(as(fin.migrator, LOCAL_USER_ID, (tx) => run(tx, refused, (row) => row))).rejects.toMatchObject(refusedBy(op, target));
    expect(await auditedRows(target)).toBe(before);
  });

  // Forced row-level security gives the owner no policy, so its DELETE or UPDATE matches no row and runs no row
  // trigger. Lifting FORCE in the refused statement's transaction lets the owner see the rows; the refusal rolls the
  // lift back with it
  it.each<[string, string, PgTable, SQL]>([
    ['DELETE', getTableName(expenses), expenses, drizzleSql`DELETE FROM ${expenses}`],
    ['DELETE', getTableName(expenseChanges), expenseChanges, drizzleSql`DELETE FROM ${expenseChanges}`],
    ['UPDATE', getTableName(expenseChanges), expenseChanges, drizzleSql`UPDATE ${expenseChanges} SET kind = 'created'`],
  ])('%s on %s, which forces row-level security, seeing the rows, and FORCE stays', async (op, _name, target, refused) => {
    const before = await auditedRows(target);
    expect(before).toBeGreaterThan(0);
    const lifted = as(fin.migrator, LOCAL_USER_ID, async (tx) => {
      await run(tx, drizzleSql`ALTER TABLE ${target} NO FORCE ROW LEVEL SECURITY`, (row) => row);
      return run(tx, refused, (row) => row);
    });
    await expect(lifted).rejects.toMatchObject(refusedBy(op, target));
    expect(await auditedRows(target)).toBe(before);
    expect(await forcesRowSecurity(target)).toBe(true);
  });
});

describe('5: a soft-deleted expense is gone for users and kept for audit', () => {
  it('is not listed', async () => {
    const result = await as(fin.reader, LOCAL_USER_ID, (tx) => listDataset(tx, listQuery));
    expect(result.rows.map((row) => row.ref)).not.toContain(aDeleted.ref);
  });

  it(`is not visible to a direct SELECT as ${FIN_READER}`, async () => {
    const select = sql`SELECT id::text AS id FROM fin.expenses WHERE id = ${aDeleted.id}::bigint`;
    expect(await as(fin.reader, LOCAL_USER_ID, (tx) => tx.query(select, (raw) => idRow.parse(raw)))).toEqual([]);
  });

  it(`is read by ${AUDIT_READER} with its deleted fields`, async () => {
    const row = await stored(aDeleted.id);
    expect(row?.deleted_at).not.toBeNull();
    expect(row?.deleted_by).toBe(LOCAL_USER_ID);
  });
});

describe('6: reads and writes with no request context are refused', () => {
  it(`a read as ${FIN_READER}`, async () => {
    await expect(fin.reader.transaction((tx) => listDataset(tx, listQuery))).rejects.toThrow(DatabaseQueryError);
  });

  it(`an insert as ${FIN_WRITER}, and nothing is saved`, async () => {
    const before = await expensesOf(LOCAL_USER_ID);
    const insert = sql`INSERT INTO fin.expenses (spent_on, description, category_id, amount) VALUES ('2026-11-03', 'x', 'food', '1.00')`;
    await expect(fin.writer.transaction((tx) => tx.execute(insert))).rejects.toThrow(DatabaseQueryError);
    expect(await expensesOf(LOCAL_USER_ID)).toBe(before);
  });
});

test('8: an update by A shows in the row and as an updated change record', async () => {
  const { ref } = await add(LOCAL_USER_ID);
  const row = await as(fin.writer, LOCAL_USER_ID, (tx) => updateExpense(tx, ref, { amount: '20.00' }, options));
  expect(row.values).toMatchObject({ amount: '20.00', updatedByUserId: 'Local developer' });
  expect(row.values['updatedAt']).toEqual(expect.any(String));
  const events = await as(fin.reader, LOCAL_USER_ID, (tx) => recordHistory(tx, { dataset: 'expenses', ref }));
  expect(events.map((event) => [event.kind, event.changes])).toEqual([
    ['created', expect.any(Array)],
    ['updated', [{ column: 'amount', before: '12.50', after: '20.00' }]],
  ]);
});

describe('9: changes A may not make are refused, and nothing changes', () => {
  it('the expense of B by command and by direct UPDATE', async () => {
    const before = await stored(bLive.id);
    await expect(as(fin.writer, LOCAL_USER_ID, (tx) => updateExpense(tx, bLive.ref, { amount: '1.00' }, options))).rejects.toThrow(NotFoundError);
    const update = sql`UPDATE fin.expenses SET amount = '1.00' WHERE id = ${bLive.id}::bigint`;
    expect(await as(fin.writer, LOCAL_USER_ID, (tx) => tx.execute(update))).toBe(0);
    expect(await stored(bLive.id)).toEqual(before);
  });

  it('a soft-deleted expense of A by command and by direct UPDATE', async () => {
    const before = await stored(aDeleted.id);
    await expect(as(fin.writer, LOCAL_USER_ID, (tx) => updateExpense(tx, aDeleted.ref, { amount: '1.00' }, options))).rejects.toThrow(
      NotFoundError,
    );
    const update = sql`UPDATE fin.expenses SET amount = '1.00' WHERE id = ${aDeleted.id}::bigint`;
    expect(await refusalCode(as(fin.writer, LOCAL_USER_ID, (tx) => tx.execute(update)))).toBe('42501');
    expect(await stored(aDeleted.id)).toEqual(before);
  });

  // One statement per column, since the sql tag takes values only, never identifiers; each with the refusal's code
  const protectedUpdates = (): [string, SqlStatement, string][] => [
    // A literal key is refused by the identity column itself (428C9: only DEFAULT is allowed), before any grant check
    ['id (key) to a literal', sql`UPDATE fin.expenses SET id = 999999 WHERE id = ${aLive.id}::bigint`, '428C9'],
    // DEFAULT passes the identity rule, so this reaches the grant check: no UPDATE on the key
    ['id (key) to DEFAULT', sql`UPDATE fin.expenses SET id = DEFAULT WHERE id = ${aLive.id}::bigint`, '42501'],
    ['owner_user_id (key)', sql`UPDATE fin.expenses SET owner_user_id = ${OTHER_USER}::uuid WHERE id = ${aLive.id}::bigint`, '42501'],
    ['created_by_user_id (identity)', sql`UPDATE fin.expenses SET created_by_user_id = ${OTHER_USER}::uuid WHERE id = ${aLive.id}::bigint`, '42501'],
    ['created_by_app_id (internal)', sql`UPDATE fin.expenses SET created_by_app_id = 'forged' WHERE id = ${aLive.id}::bigint`, '42501'],
  ];

  it.each([
    ['id (key) to a literal'],
    ['id (key) to DEFAULT'],
    ['owner_user_id (key)'],
    ['created_by_user_id (identity)'],
    ['created_by_app_id (internal)'],
  ])('a direct UPDATE of %s', async (what) => {
    const found = protectedUpdates().find(([each]) => each === what);
    if (found === undefined) {throw new Error(`no statement for ${what}`);}
    const [, statement, expected] = found;
    const before = await stored(aLive.id);
    expect(await refusalCode(as(fin.writer, LOCAL_USER_ID, (tx) => tx.execute(statement)))).toBe(expected);
    expect(await stored(aLive.id)).toEqual(before);
  });
});

test(`${FIN_READER} reads only the change records of A`, async () => {
  const select = sql`SELECT expense_id::text AS id FROM fin.expense_changes`;
  const ids = new Set((await as(fin.reader, LOCAL_USER_ID, (tx) => tx.query(select, (raw) => idRow.parse(raw)))).map((row) => row.id));
  expect(ids.has(aLive.id)).toBe(true);
  expect(ids.has(bLive.id)).toBe(false);
});

describe('SC-007: no service login changes the schema', () => {
  const statements = (): [string, SqlStatement][] => [
    ['CREATE TABLE', sql`CREATE TABLE fin.planted (id integer)`],
    ['ALTER TABLE', sql`ALTER TABLE fin.expenses ADD COLUMN planted integer`],
    ['DROP TABLE', sql`DROP TABLE fin.expenses`],
  ];

  it.each([FIN_READER, FIN_WRITER, AUDIT_READER])('as %s', async (login) => {
    const db = serviceLogins().find(([each]) => each === login)?.[1];
    if (db === undefined) {throw new Error(`no login ${login}`);}
    for (const [what, statement] of statements()) {
      const code = await refusalCode(as(db, LOCAL_USER_ID, (tx) => tx.execute(statement)));
      expect([what, code]).toEqual([what, '42501']);
    }
  });
});
