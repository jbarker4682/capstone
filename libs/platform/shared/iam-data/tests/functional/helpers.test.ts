import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { QueryBuilder } from 'drizzle-orm/pg-core';
import { bootstrapTenant, createDatabase, migrate, run, sql, withSettings, type Database, type Queryable, type SqlStatement } from 'platform-shared-postgres';
import { migrationSql } from 'tools-schema';
import { createTestTenant, type TestTenant } from 'tools-test-isolated/postgres';
import { z } from 'zod';
import { REQUIRED_EXTENSIONS } from '../../src/index.ts';
import * as fixture from './fixtures/schema.ts';

const traceId = () => randomBytes(16).toString('hex');

const MIGRATION = {
  userId: randomUUID(),
  appId: 'platform-db-migrate-app',
  appVersion: '0.1.0',
};
const USER = { userId: randomUUID(), appId: 'platform-chat-app', appVersion: '1.2.3' };
// A second user; every *_by_user_id column references fxt.users, so each acting user must exist
const DELETER = { userId: randomUUID(), appId: 'platform-audit-app', appVersion: '2.0.0' };

let tenant: TestTenant;
let folder: string;
let migrator: Database;
let writer: Database;
let reader: Database;
let auditor: Database;

beforeAll(async () => {
  tenant = await createTestTenant({ groups: ['fxt_reader', 'fxt_writer', 'audit_reader'], bootstrap: bootstrapTenant });
  folder = await mkdtemp(join(tmpdir(), 'iam-helpers-'));
  await writeFile(join(folder, '0000_create_fxt_items_table.sql'), await migrationSql(fixture));
  const { migrator: migratorLogin, fxt_reader: readerLogin, fxt_writer: writerLogin, audit_reader: auditLogin } = tenant.logins;
  if (migratorLogin === undefined || readerLogin === undefined || writerLogin === undefined || auditLogin === undefined) {
    throw new Error('the test tenant lacks a login');
  }
  migrator = createDatabase(migratorLogin);
  reader = createDatabase(readerLogin);
  writer = createDatabase(writerLogin);
  auditor = createDatabase(auditLogin);
  await migrate(migrator, { folder, domain: 'fxt', identity: { ...MIGRATION, traceId: traceId() }, extensions: REQUIRED_EXTENSIONS });
  // Every acting user must exist: owner_user_id and every *_by_user_id column reference fxt.users. One statement, so
  // the migration user's row can name itself as its creator (the foreign key is checked at the end of the statement)
  await asUser(migrator, { ...MIGRATION }, (tx) =>
    tx.execute(
      sql`INSERT INTO fxt.users (id) VALUES (${MIGRATION.userId}::uuid), (${USER.userId}::uuid), (${DELETER.userId}::uuid)`,
    ),
  );
});

afterAll(async () => {
  await auditor.close();
  await writer.close();
  await reader.close();
  await migrator.close();
  await tenant.drop();
  await rm(folder, { recursive: true, force: true });
});

function asUser<T>(db: Database, identity: typeof USER, work: (tx: Queryable) => Promise<T>, trace = traceId(), span?: string): Promise<T> {
  const settings = {
    'ctx.user_id': identity.userId,
    'ctx.app_id': identity.appId,
    'ctx.app_version': identity.appVersion,
    'ctx.trace_id': trace,
    ...(span === undefined ? {} : { 'ctx.span_id': span }),
  };
  return withSettings(db, settings, work);
}

const insertedId = z.object({ id: z.string() }).transform((row) => row.id);
const stored = z.object({
  created_at: z.date(),
  created_by_user_id: z.string(),
  created_by_app_id: z.string(),
  created_by_app_version: z.string(),
  created_by_db_role: z.string(),
  deleted_at: z.date().nullable(),
  deleted_by_user_id: z.string().nullable(),
  deleted_by_app_id: z.string().nullable(),
  deleted_by_app_version: z.string().nullable(),
  deleted_by_db_role: z.string().nullable(),
});

async function insertItem(db: Database, label: string): Promise<string> {
  const [id] = await asUser(db, USER, (tx) =>
    tx.query(sql`INSERT INTO fxt.items (label) VALUES (${label}) RETURNING id::text AS id`, (row) => insertedId.parse(row)),
  );
  if (id === undefined) throw new Error('the insert returned no id');
  return id;
}

async function readItem(id: string) {
  const [row] = await asUser(writer, USER, (tx) =>
    tx.query(sql`SELECT * FROM fxt.items WHERE id = ${id}::bigint`, (value) => stored.parse(value)),
  );
  if (row === undefined) throw new Error(`item ${id} not found`);
  return row;
}

const SUPPLIED = '2001-02-03T04:05:06Z';
const OTHER_USER = randomUUID();

// One statement per column, since the sql tag takes values only, never identifiers
const supplyingInserts: [string, SqlStatement][] = [
  ['created_at', sql`INSERT INTO fxt.items (label, created_at) VALUES ('x', ${SUPPLIED})`],
  ['created_by_user_id', sql`INSERT INTO fxt.items (label, created_by_user_id) VALUES ('x', ${OTHER_USER})`],
  ['created_by_app_id', sql`INSERT INTO fxt.items (label, created_by_app_id) VALUES ('x', 'forged')`],
  ['created_by_app_version', sql`INSERT INTO fxt.items (label, created_by_app_version) VALUES ('x', '9.9.9')`],
  ['created_by_db_role', sql`INSERT INTO fxt.items (label, created_by_db_role) VALUES ('x', 'forged')`],
  ['deleted_at', sql`INSERT INTO fxt.items (label, deleted_at) VALUES ('x', ${SUPPLIED})`],
  ['deleted_by_user_id', sql`INSERT INTO fxt.items (label, deleted_by_user_id) VALUES ('x', ${OTHER_USER})`],
  ['deleted_by_app_id', sql`INSERT INTO fxt.items (label, deleted_by_app_id) VALUES ('x', 'forged')`],
  ['deleted_by_app_version', sql`INSERT INTO fxt.items (label, deleted_by_app_version) VALUES ('x', '9.9.9')`],
  ['deleted_by_db_role', sql`INSERT INTO fxt.items (label, deleted_by_db_role) VALUES ('x', 'forged')`],
];

test.each(supplyingInserts)('an insert that supplies %s is refused (critique R6-C3)', async (_column, statement) => {
  await expect(asUser(writer, USER, (tx) => tx.execute(statement))).rejects.toMatchObject({ code: '42501' });
});

test('an insert records the context and the executing login', async () => {
  const row = await readItem(await insertItem(writer, 'Lunch'));
  expect(row).toMatchObject({
    created_by_user_id: USER.userId,
    created_by_app_id: USER.appId,
    created_by_app_version: USER.appVersion,
    created_by_db_role: `${tenant.name}_fxt_writer`,
    deleted_at: null,
    deleted_by_db_role: null,
  });
});

test('even the owning migrator cannot supply identity values: they are overwritten (critique R4-C6)', async () => {
  const [id] = await asUser(migrator, USER, (tx) =>
    tx.query(
      sql`INSERT INTO fxt.items (label, created_at, created_by_user_id, created_by_db_role, deleted_at)
          VALUES ('seed', ${SUPPLIED}, ${OTHER_USER}, 'forged', ${SUPPLIED}) RETURNING id::text AS id`,
      (row) => insertedId.parse(row),
    ),
  );
  if (id === undefined) throw new Error('the insert returned no id');
  const row = await readItem(id);
  expect(row.created_at.toISOString()).not.toBe(new Date(SUPPLIED).toISOString());
  expect(row).toMatchObject({ created_by_user_id: USER.userId, created_by_db_role: `${tenant.name}_migrator`, deleted_at: null });
});

test('a soft delete records the context user, app, version, and the executing login', async () => {
  const id = await insertItem(writer, 'Taxi');
  const deleter = DELETER;
  await asUser(writer, deleter, (tx) => tx.execute(sql`UPDATE fxt.items SET deleted_at = ${SUPPLIED} WHERE id = ${id}::bigint`));
  const row = await readItem(id);
  expect(row.deleted_at?.toISOString()).not.toBe(new Date(SUPPLIED).toISOString());
  expect(row).toMatchObject({
    deleted_by_user_id: deleter.userId,
    deleted_by_app_id: deleter.appId,
    deleted_by_app_version: deleter.appVersion,
    deleted_by_db_role: `${tenant.name}_fxt_writer`,
  });
});

test('a repeat soft delete and an undelete are refused', async () => {
  const id = await insertItem(writer, 'Rent');
  const softDelete = sql`UPDATE fxt.items SET deleted_at = now() WHERE id = ${id}::bigint`;
  await asUser(writer, USER, (tx) => tx.execute(softDelete));
  await expect(asUser(writer, USER, (tx) => tx.execute(softDelete))).rejects.toMatchObject({ code: '42501' });
  await expect(
    asUser(writer, USER, (tx) => tx.execute(sql`UPDATE fxt.items SET deleted_at = NULL WHERE id = ${id}::bigint`)),
  ).rejects.toMatchObject({ code: '42501' });
});

test('the writer cannot set a deleted column directly', async () => {
  const id = await insertItem(writer, 'Gym');
  await expect(
    asUser(writer, USER, (tx) =>
      tx.execute(sql`UPDATE fxt.items SET deleted_by_user_id = ${OTHER_USER} WHERE id = ${id}::bigint`),
    ),
  ).rejects.toMatchObject({ code: '42501' });
});

// History is read the way the audit trail (T056) will read it: through the change tables' Drizzle objects, as audit_reader
const qb = new QueryBuilder();

const changeRow = z.object({
  id: z.string(),
  entry_id: z.string(),
  owner_user_id: z.string(),
  kind: z.string(),
  before: z.record(z.string(), z.string().nullable()).nullable(),
  after: z.record(z.string(), z.string().nullable()),
  trace_id: z.string(),
  span_id: z.string().nullable(),
  created_by_user_id: z.string(),
  created_by_app_id: z.string(),
  created_by_db_role: z.string(),
});

async function insertEntry(amount: string, trace: string, span?: string, identity = USER): Promise<string> {
  const [id] = await asUser(
    writer,
    identity,
    (tx) => tx.query(sql`INSERT INTO fxt.entries (amount) VALUES (${amount}) RETURNING id::text AS id`, (row) => insertedId.parse(row)),
    trace,
    span,
  );
  if (id === undefined) throw new Error('the insert returned no id');
  return id;
}

function changeRows(id: string) {
  const changes = fixture.entryChanges;
  return auditor.transaction((tx) =>
    run(tx, qb.select().from(changes).where(eq(changes.recordId, BigInt(id))).orderBy(changes.id), (row) => changeRow.parse(row)),
  );
}

test('an insert writes one created change carrying the trace id', async () => {
  const trace = traceId();
  const id = await insertEntry('0.10', trace);
  const [change, ...moreChanges] = await changeRows(id);
  expect(moreChanges).toEqual([]);
  expect(change).toMatchObject({
    kind: 'created',
    before: null,
    owner_user_id: USER.userId,
    trace_id: trace,
    span_id: null,
    created_by_user_id: USER.userId,
    created_by_app_id: USER.appId,
    created_by_db_role: `${tenant.name}_fxt_writer`,
  });
  // Every value is stored as text, so the decimal keeps its exact form
  expect(change?.after).toMatchObject({ id, amount: '0.10', owner_user_id: USER.userId, deleted_at: null });
});

test('a span id in the context lands on the change row', async () => {
  const span = randomBytes(8).toString('hex');
  const [change] = await changeRows(await insertEntry('2.00', traceId(), span));
  expect(change?.span_id).toBe(span);
});

test('an invalid span id refuses the insert', async () => {
  await expect(insertEntry('2.00', traceId(), 'not-a-span')).rejects.toMatchObject({ code: '23514' });
});

test('a soft delete writes a soft_deleted change with the full after image and its own trace (critique R7-C10)', async () => {
  const id = await insertEntry('12.50', traceId());
  const trace = traceId();
  await asUser(writer, USER, (tx) => tx.execute(sql`UPDATE fxt.entries SET deleted_at = now() WHERE id = ${id}::bigint`), trace);
  const [, deleted] = await changeRows(id);
  expect(deleted).toMatchObject({ kind: 'soft_deleted', trace_id: trace, created_by_db_role: `${tenant.name}_fxt_writer` });
  expect(deleted?.before).toMatchObject({ deleted_at: null, amount: '12.50' });
  expect(deleted?.after).toMatchObject({
    amount: '12.50',
    deleted_by_user_id: USER.userId,
    deleted_by_app_id: USER.appId,
    deleted_by_db_role: `${tenant.name}_fxt_writer`,
  });
  expect(deleted?.after['deleted_at']).not.toBeNull();
});

test('an insert without a trace id is refused (critique R6-C4)', async () => {
  const settings = { 'ctx.user_id': USER.userId, 'ctx.app_id': USER.appId, 'ctx.app_version': USER.appVersion };
  await expect(
    withSettings(writer, settings, (tx) => tx.execute(sql`INSERT INTO fxt.entries (amount) VALUES ('1.00')`)),
  ).rejects.toThrow();
});

// One statement per table, since the sql tag takes values only, never identifiers
const ownerRefusals: [string, SqlStatement][] = [
  ['DELETE on a record table', sql`DELETE FROM fxt.items`],
  ['DELETE on a change table', sql`DELETE FROM fxt.item_changes`],
  ['UPDATE on a change table', sql`UPDATE fxt.item_changes SET kind = 'created'`],
  ['TRUNCATE on a change table', sql`TRUNCATE fxt.entry_changes`],
];

test.each(ownerRefusals)('the owning migrator is refused %s (critique R7-C2)', async (_what, statement) => {
  await insertItem(writer, 'Kept');
  await expect(asUser(migrator, MIGRATION, (tx) => tx.execute(statement))).rejects.toMatchObject({ code: '42501' });
});

test('item history is readable through changesOf by audit_reader', async () => {
  const id = await insertItem(writer, 'Audited');
  const changes = fixture.itemChanges;
  const rows = await auditor.transaction((tx) =>
    run(tx, qb.select({ kind: changes.kind }).from(changes).where(eq(changes.recordId, BigInt(id))), (row) => z.object({ kind: z.string() }).parse(row)),
  );
  expect(rows).toEqual([{ kind: 'created' }]);
});

test('an update of a measure fills the update columns and writes an updated change with both images', async () => {
  const id = await insertEntry('2.00', traceId());
  const trace = traceId();
  await asUser(writer, USER, (tx) => tx.execute(sql`UPDATE fxt.entries SET amount = '3.00' WHERE id = ${id}::bigint`), trace);
  const [, updated, ...more] = await changeRows(id);
  expect(more).toEqual([]);
  expect(updated).toMatchObject({ kind: 'updated', trace_id: trace, created_by_user_id: USER.userId, created_by_db_role: `${tenant.name}_fxt_writer` });
  expect(updated?.before).toMatchObject({ amount: '2.00', updated_at: null });
  expect(updated?.after).toMatchObject({
    amount: '3.00',
    updated_by_user_id: USER.userId,
    updated_by_app_id: USER.appId,
    updated_by_app_version: USER.appVersion,
    updated_by_db_role: `${tenant.name}_fxt_writer`,
  });
  expect(updated?.after['updated_at']).not.toBeNull();
});

test('a change to an identity column is refused, even for the owning migrator, and nothing changes', async () => {
  const id = await insertItem(writer, 'Locked');
  await expect(
    asUser(migrator, MIGRATION, (tx) => tx.execute(sql`UPDATE fxt.items SET created_by_app_id = 'forged' WHERE id = ${id}::bigint`)),
  ).rejects.toMatchObject({ code: '0A000' });
  expect((await readItem(id)).created_by_app_id).toBe(USER.appId);
});

test("a reader reads the changes to the acting user's records only", async () => {
  await insertEntry('4.00', traceId());
  await insertEntry('5.00', traceId(), undefined, DELETER);
  const owners = await asUser(reader, USER, (tx) =>
    tx.query(sql`SELECT owner_user_id::text AS owner FROM fxt.entry_changes`, (row) => z.object({ owner: z.string() }).parse(row).owner),
  );
  expect(owners.length).toBeGreaterThan(0);
  expect(new Set(owners)).toEqual(new Set([USER.userId]));
});
