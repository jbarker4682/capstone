import { randomBytes } from 'node:crypto';
import { LOCAL_USER_ID, SYSTEM_DB_MIGRATE_USER_ID, withDataContext } from 'platform-shared-iam-data';
import { DatabaseQueryError, sql, withSettings, type Queryable, type SqlStatement } from 'platform-shared-postgres';
import { z } from 'zod';
import { addExpense, FIN_WRITER, softDeleteExpense, updateExpense } from '../../src/index.ts';
import { finTestTenant, traceId, type FinTestTenant } from './fin-test-tenant.ts';

const APP = { appId: 'platform-chat-app', appVersion: '0.1.0' };
const options = { timeZone: 'America/New_York', now: new Date('2026-11-04T15:00:00Z') };
const lunch = { spentOn: '2026-11-03', description: 'Team lunch', categoryId: 'Food', amount: '12.50' };
const refusedLunch = { ...lunch, description: 'Refused lunch' };

let fin: FinTestTenant;
// The writer's sessions start as its group (ADR 0070), so every trigger records FIN_WRITER: the identity, update and
// soft-delete triggers as current_user, the change trigger from the role setting

/** Traces chosen here, so each change record can be matched to the event that wrote it. */
const traces = { added: traceId(), spanned: traceId(), deleted: traceId(), updatedAdd: traceId(), updated: traceId(), refused: traceId() };
const span = randomBytes(8).toString('hex');

/** Primary keys as text: added then soft-deleted, added with a span id, and added then updated. */
let deletedId: string;
let spannedId: string;
let updatedId: string;

const idOf = (ref: string) => Buffer.from(ref, 'base64url').toString('utf8');

function inContext<T>(trace: string, work: (tx: Queryable) => Promise<T>, spanId?: string): Promise<T> {
  const context = { userId: LOCAL_USER_ID, ...APP, traceId: trace };
  return withDataContext(fin.writer, spanId === undefined ? context : { ...context, spanId }, work);
}

const storedRow = z.object({
  created_at: z.string().nullable(),
  created_by_user_id: z.string(),
  created_by_app_id: z.string(),
  created_by_app_version: z.string(),
  created_by_db_role: z.string(),
  updated_at: z.string().nullable(),
  updated_by_user_id: z.string().nullable(),
  updated_by_app_id: z.string().nullable(),
  updated_by_app_version: z.string().nullable(),
  updated_by_db_role: z.string().nullable(),
  deleted_at: z.string().nullable(),
  deleted_by_user_id: z.string().nullable(),
  deleted_by_app_id: z.string().nullable(),
  deleted_by_app_version: z.string().nullable(),
  deleted_by_db_role: z.string().nullable(),
});

/** A row as stored, read through audit_rdr_grp, which sees every row, soft-deleted ones included. */
async function stored(id: string): Promise<z.infer<typeof storedRow> | undefined> {
  const [row] = await fin.auditor.query(
    sql`SELECT created_at::text AS created_at, created_by_user_id::text AS created_by_user_id, created_by_app_id,
      created_by_app_version, created_by_db_role,
      updated_at::text AS updated_at, updated_by_user_id::text AS updated_by_user_id, updated_by_app_id,
      updated_by_app_version, updated_by_db_role,
      deleted_at::text AS deleted_at, deleted_by_user_id::text AS deleted_by_user_id, deleted_by_app_id,
      deleted_by_app_version, deleted_by_db_role
      FROM fin.expenses WHERE id = ${id}::bigint`,
    (raw) => storedRow.parse(raw),
  );
  return row;
}

const image = z.record(z.string(), z.string().nullable());
const changeRow = z.object({
  kind: z.string(),
  before: image.nullable(),
  after: image,
  trace_id: z.string(),
  span_id: z.string().nullable(),
  created_by_user_id: z.string(),
  created_by_app_id: z.string(),
  created_by_db_role: z.string(),
});

/** An expense's change records in the order they were written. */
function changes(id: string): Promise<z.infer<typeof changeRow>[]> {
  return fin.auditor.query(
    sql`SELECT kind, before, after, trace_id, span_id, created_by_user_id::text AS created_by_user_id, created_by_app_id,
      created_by_db_role FROM fin.expense_changes WHERE expense_id = ${id}::bigint ORDER BY id`,
    (raw) => changeRow.parse(raw),
  );
}

const countRow = z.object({ n: z.number() });

async function count(statement: SqlStatement): Promise<number> {
  const [row] = await fin.auditor.query(statement, (raw) => countRow.parse(raw));
  return row?.n ?? 0;
}

/** The database's refusal code; fails the test when the work did not fail with a DatabaseQueryError. */
async function refusalCode(promise: Promise<unknown>): Promise<string | undefined> {
  const error: unknown = await promise.then(
    () => undefined,
    (thrown: unknown) => thrown,
  );
  if (!(error instanceof DatabaseQueryError)) {throw new Error('expected a DatabaseQueryError');}
  return error.code;
}

/** The refusal code of the add whose change record fails the span id check. */
let refusedCode: string | undefined;

beforeAll(async () => {
  fin = await finTestTenant();
  const deleted = await inContext(traces.added, (tx) => addExpense(tx, lunch, options));
  deletedId = idOf(deleted.ref);
  spannedId = idOf((await inContext(traces.spanned, (tx) => addExpense(tx, lunch, options), span)).ref);
  const updated = await inContext(traces.updatedAdd, (tx) => addExpense(tx, lunch, options));
  updatedId = idOf(updated.ref);
  await inContext(traces.deleted, (tx) => softDeleteExpense(tx, deleted.ref));
  await inContext(traces.updated, (tx) => updateExpense(tx, updated.ref, { amount: '20.00' }, options));
  // Set directly, past withDataContext's checks, so the change table's own span id check refuses the change row
  const settings = {
    'ctx.user_id': LOCAL_USER_ID,
    'ctx.app_id': APP.appId,
    'ctx.app_version': APP.appVersion,
    'ctx.trace_id': traces.refused,
    'ctx.span_id': 'not-a-span',
  };
  refusedCode = await refusalCode(withSettings(fin.writer, settings, (tx) => addExpense(tx, refusedLunch, options)));
});

afterAll(() => fin.close());

test("1: an add fills every identity column from the context and the login's group, with no value from the code", async () => {
  expect(await stored(spannedId)).toEqual({
    created_at: expect.any(String),
    created_by_user_id: LOCAL_USER_ID,
    created_by_app_id: APP.appId,
    created_by_app_version: APP.appVersion,
    created_by_db_role: FIN_WRITER,
    updated_at: null,
    updated_by_user_id: null,
    updated_by_app_id: null,
    updated_by_app_version: null,
    updated_by_db_role: null,
    deleted_at: null,
    deleted_by_user_id: null,
    deleted_by_app_id: null,
    deleted_by_app_version: null,
    deleted_by_db_role: null,
  });
});

describe('2: an add writes one created change record with the stored values and the trace', () => {
  it('with no span id', async () => {
    const [created] = await changes(deletedId);
    expect(created).toMatchObject({
      kind: 'created',
      before: null,
      trace_id: traces.added,
      span_id: null,
      created_by_user_id: LOCAL_USER_ID,
      created_by_app_id: APP.appId,
      // The trigger is SECURITY DEFINER, owned by the migrator; the change row still names the writer login
      created_by_db_role: FIN_WRITER,
    });
    // The image is the stored row, whose creator the identity trigger recorded as the group
    expect(created?.after).toMatchObject({ id: deletedId, description: 'Team lunch', amount: '12.50', created_by_db_role: FIN_WRITER });
  });

  it('with a span id', async () => {
    const records = await changes(spannedId);
    expect(records.map((record) => [record.kind, record.trace_id, record.span_id])).toEqual([['created', traces.spanned, span]]);
  });
});

test('3: an add whose change record cannot be written is refused, and neither the expense nor a change record exists', async () => {
  expect(refusedCode).toBe('23514');
  expect(await count(sql`SELECT count(*)::integer AS n FROM fin.expenses WHERE description = ${refusedLunch.description}`)).toBe(0);
  expect(await count(sql`SELECT count(*)::integer AS n FROM fin.expense_changes WHERE trace_id = ${traces.refused}`)).toBe(0);
});

test('4: a soft delete fills the deleted columns, writes a soft_deleted change record with its trace, and keeps the row', async () => {
  expect(await stored(deletedId)).toMatchObject({
    deleted_at: expect.any(String),
    deleted_by_user_id: LOCAL_USER_ID,
    deleted_by_app_id: APP.appId,
    deleted_by_app_version: APP.appVersion,
    deleted_by_db_role: FIN_WRITER,
  });
  const records = await changes(deletedId);
  expect(records.map((record) => [record.kind, record.trace_id, record.created_by_db_role])).toEqual([
    ['created', traces.added, FIN_WRITER],
    ['soft_deleted', traces.deleted, FIN_WRITER],
  ]);
});

describe('5: the owning migrator cannot change or remove records (critique R7-C2)', () => {
  const migration = {
    'ctx.user_id': SYSTEM_DB_MIGRATE_USER_ID,
    'ctx.app_id': 'platform-db-migrate-app',
    'ctx.app_version': '0.1.0',
  };
  const asMigrator = (statement: SqlStatement) => withSettings(fin.migrator, { ...migration, 'ctx.trace_id': traceId() }, (tx) => tx.execute(statement));

  // One statement per table, since the sql tag takes values only, never identifiers; each with the refusal's code
  const refused = (): [string, SqlStatement, string][] => [
    ['UPDATE of iam.user_changes', sql`UPDATE iam.user_changes SET kind = 'created'`, '42501'],
    ['DELETE of iam.user_changes', sql`DELETE FROM iam.user_changes`, '42501'],
    ['UPDATE of fin.category_changes', sql`UPDATE fin.category_changes SET kind = 'created'`, '42501'],
    ['DELETE of fin.category_changes', sql`DELETE FROM fin.category_changes`, '42501'],
    ['DELETE of iam.users', sql`DELETE FROM iam.users`, '42501'],
    ['DELETE of fin.categories', sql`DELETE FROM fin.categories`, '42501'],
    // A soft delete in the same statement must not carry an identity change past the change trigger (PR #149 review)
    ['UPDATE of iam.apps identity with a soft delete', sql`UPDATE iam.apps SET created_by_app_id = 'forged', deleted_at = now()`, '0A000'],
    // A table other tables reference is refused by PostgreSQL's foreign-key check (0A000) before its BEFORE
    // TRUNCATE trigger runs; T054 checks every table has that trigger
    ['TRUNCATE of iam.users', sql`TRUNCATE iam.users`, '0A000'],
    ['TRUNCATE of fin.categories', sql`TRUNCATE fin.categories`, '0A000'],
    ['TRUNCATE of fin.expenses', sql`TRUNCATE fin.expenses`, '0A000'],
    // Nothing references a change table, so its refuse_truncate trigger refuses it
    ['TRUNCATE of fin.expense_changes', sql`TRUNCATE fin.expense_changes`, '42501'],
  ];

  it.each(refused().map(([what]) => [what]))('%s is refused', async (what) => {
    const found = refused().find(([each]) => each === what);
    if (found === undefined) {throw new Error(`no statement for ${what}`);}
    const [, statement, expected] = found;
    expect(await refusalCode(asMigrator(statement))).toBe(expected);
  });

  // FORCE row-level security gives the migrator no policy to see these rows by, so the statement matches none and the
  // row trigger never runs: nothing is removed or changed, which the audit login's counts confirm
  const hidden = (): [string, SqlStatement][] => [
    ['DELETE of fin.expenses', sql`DELETE FROM fin.expenses`],
    ['DELETE of fin.expense_changes', sql`DELETE FROM fin.expense_changes`],
    ['UPDATE of fin.expense_changes', sql`UPDATE fin.expense_changes SET kind = 'created'`],
  ];

  it.each(hidden().map(([what]) => [what]))('%s matches no row, and nothing changes', async (what) => {
    const found = hidden().find(([each]) => each === what);
    if (found === undefined) {throw new Error(`no statement for ${what}`);}
    const expensesBefore = await count(sql`SELECT count(*)::integer AS n FROM fin.expenses`);
    const changesBefore = await count(sql`SELECT count(*)::integer AS n FROM fin.expense_changes WHERE kind = 'created'`);
    expect(await asMigrator(found[1])).toBe(0);
    expect(await count(sql`SELECT count(*)::integer AS n FROM fin.expenses`)).toBe(expensesBefore);
    expect(await count(sql`SELECT count(*)::integer AS n FROM fin.expense_changes WHERE kind = 'created'`)).toBe(changesBefore);
  });
});

test('6: an update fills the updated columns and writes an updated change record with both values and its trace', async () => {
  expect(await stored(updatedId)).toMatchObject({
    updated_at: expect.any(String),
    updated_by_user_id: LOCAL_USER_ID,
    updated_by_app_id: APP.appId,
    updated_by_app_version: APP.appVersion,
    updated_by_db_role: FIN_WRITER,
  });
  const [, updated, ...more] = await changes(updatedId);
  expect(more).toEqual([]);
  expect(updated).toMatchObject({ kind: 'updated', trace_id: traces.updated, created_by_db_role: FIN_WRITER });
  expect(updated?.before).toMatchObject({ amount: '12.50', updated_at: null });
  expect(updated?.after).toMatchObject({ amount: '20.00', updated_by_db_role: FIN_WRITER });
});

test('SC-004: every change wrote exactly one change record with its trace, and the refused one none', async () => {
  const kinds = async (id: string) => (await changes(id)).map((record) => [record.kind, record.trace_id]);
  expect(await kinds(deletedId)).toEqual([
    ['created', traces.added],
    ['soft_deleted', traces.deleted],
  ]);
  expect(await kinds(spannedId)).toEqual([['created', traces.spanned]]);
  expect(await kinds(updatedId)).toEqual([
    ['created', traces.updatedAdd],
    ['updated', traces.updated],
  ]);
  expect(await count(sql`SELECT count(*)::integer AS n FROM fin.expense_changes WHERE trace_id = ${traces.refused}`)).toBe(0);
});
