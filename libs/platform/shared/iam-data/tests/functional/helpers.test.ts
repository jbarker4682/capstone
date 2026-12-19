import { randomBytes, randomUUID } from 'node:crypto';
import { rm } from 'node:fs/promises';
import { eq, sql as drizzleSql, type SQL } from 'drizzle-orm';
import { getTableConfig, QueryBuilder, type PgColumnBuilderBase, type PgTable } from 'drizzle-orm/pg-core';
import {
  AUDIT_READER,
  baseOfGroup,
  bootstrapTenant,
  createDatabase,
  DB_MIGRATOR_BASE,
  groupName,
  loginName,
  migrate,
  roleBase,
  run,
  tenantRoleNames,
  withSettings,
  type Database,
  type Queryable,
} from 'platform-shared-postgres';
import { createTestTenant, type TestTenant } from 'tools-test-isolated/postgres';
import { z } from 'zod';
import { bigint, changesOf, column, domain, numeric, table, text, uuid } from '../../src/helpers/index.ts';
import { REQUIRED_EXTENSIONS } from '../../src/index.ts';
import { columnOf, generatedNames } from './support/generated-domain.ts';
import { migrationFolder, schemaModule } from './support/schema-module.ts';

// The helpers' triggers, grants, history and policies against PostgreSQL, on a generated domain of its own, so the
// test depends only on the helpers

const SEED = 1;
const names = generatedNames(SEED);
const { random } = names;
const identifier = (name: string) => drizzleSql.identifier(name);
const traceId = () => randomBytes(16).toString('hex');
const appOf = () => ({ appId: `${names.word()}-${names.word()}`, appVersion: `${random.int(0, 9)}.${random.int(0, 9)}.${random.int(0, 9)}` });
let written = 0;
const value = () => {
  written += 1;
  return `${names.word()}${written}`;
};

const ownerName = names.domain();
const READER = groupName(roleBase(ownerName, 'reader'));
const WRITER = groupName(roleBase(ownerName, 'writer'));
const owner = domain(ownerName);
const label = names.column();
const softName = names.table();
const softColumns: Record<string, PgColumnBuilderBase> = {
  id: bigint('id', { mode: 'bigint' }).primaryKey().generatedAlwaysAsIdentity(),
  [label.key]: column(text(label.name).notNull(), { rules: { minLength: 1, maxLength: 50, trim: true } }),
};
const soft = table(owner, softName, { kind: 'system', softDelete: true, grants: { [WRITER]: ['select', 'insert', 'soft-delete'] }, columns: softColumns });
const usersName = names.table();
const users = table(owner, usersName, { kind: 'system', users: true, grants: {}, columns: { id: uuid('id').primaryKey() } });
const measure = names.column();
const ownedName = names.table();
const ownedColumns: Record<string, PgColumnBuilderBase> = {
  id: bigint('id', { mode: 'bigint' }).primaryKey().generatedAlwaysAsIdentity(),
  [measure.key]: column(numeric(measure.name, { precision: 12, scale: 2 }).notNull(), { rules: { minValue: { value: '0', exclusive: true } } }),
};
const owned = table(owner, ownedName, {
  kind: 'user-data',
  softDelete: true,
  owner: () => users.id,
  grants: { [READER]: ['select'], [WRITER]: ['select', 'insert', 'update', 'soft-delete'], [AUDIT_READER]: ['select'] },
  columns: ownedColumns,
});
const softChanges = changesOf(soft);
const ownedChanges = changesOf(owned);
const labelColumn = identifier(label.name);
const measureColumn = identifier(measure.name);
// A decimal of two places, so the stored text keeps its exact form
const measureValue = () => `${random.int(1, 999)}.${random.int(10, 99)}`;

const MIGRATION = { userId: randomUUID(), ...appOf() };
const USER = { userId: randomUUID(), ...appOf() };
// A second user; every *_by_user_id column references the users table, so each acting user must exist
const DELETER = { userId: randomUUID(), ...appOf() };

let tenant: TestTenant;
let folder: string;
let migrator: Database;
let writer: Database;
let reader: Database;
let auditor: Database;
// A service login's sessions start as its group (ADR 0070), so every trigger records the group: the identity, update
// and soft-delete triggers as current_user, the change trigger from the role setting. The migrator acts as itself, so
// its writes record its login
let migratorLoginName: string;

beforeAll(async () => {
  tenant = await createTestTenant({ groups: [READER, WRITER, AUDIT_READER], bootstrap: bootstrapTenant, names: tenantRoleNames });
  migratorLoginName = loginName(tenant.name, DB_MIGRATOR_BASE);
  folder = await migrationFolder(owner, schemaModule(owner, { [softName]: soft, [usersName]: users, [ownedName]: owned, softChanges, userChanges: changesOf(users), ownedChanges }));
  const migratorLogin = tenant.logins[DB_MIGRATOR_BASE];
  const readerLogin = tenant.logins[baseOfGroup(READER)];
  const writerLogin = tenant.logins[baseOfGroup(WRITER)];
  const auditLogin = tenant.logins[baseOfGroup(AUDIT_READER)];
  if (migratorLogin === undefined || readerLogin === undefined || writerLogin === undefined || auditLogin === undefined) {
    throw new Error('the test tenant lacks a login');
  }
  migrator = createDatabase(migratorLogin);
  reader = createDatabase(readerLogin);
  writer = createDatabase(writerLogin);
  auditor = createDatabase(auditLogin);
  await migrate(migrator, { folder, domain: ownerName, identity: { ...MIGRATION, traceId: traceId() }, extensions: REQUIRED_EXTENSIONS });
  // Every acting user must exist: owner_user_id and every *_by_user_id column reference the users table. One
  // statement, so the migration user's row can name itself as its creator (the foreign key is checked at its end)
  await asUser(migrator, MIGRATION, (tx) =>
    run(tx, drizzleSql`INSERT INTO ${users} (id) VALUES (${MIGRATION.userId}::uuid), (${USER.userId}::uuid), (${DELETER.userId}::uuid)`, (row) => row),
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

const statement = (db: Database, query: SQL, identity = USER) => asUser(db, identity, (tx) => run(tx, query, (row) => row));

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

async function insertSoft(db: Database, labelText = value()): Promise<string> {
  const [id] = await asUser(db, USER, (tx) => run(tx, drizzleSql`INSERT INTO ${soft} (${labelColumn}) VALUES (${labelText}) RETURNING id::text AS id`, (row) => insertedId.parse(row)));
  if (id === undefined) {throw new Error('the insert returned no id');}
  return id;
}

async function readSoft(id: string) {
  const [row] = await asUser(writer, USER, (tx) => run(tx, drizzleSql`SELECT * FROM ${soft} WHERE id = ${id}::bigint`, (found) => stored.parse(found)));
  if (row === undefined) {throw new Error(`row ${id} not found`);}
  return row;
}

const SUPPLIED = '2001-02-03T04:05:06Z';
const OTHER_USER = randomUUID();
const forged = { appId: `${names.word()}-${names.word()}`, appVersion: '9.9.9', dbRole: names.word() };
// The helper-added columns a caller might try to supply, each with a value of its type
const SUPPLIED_VALUES: [string, string][] = [
  ['created_at', SUPPLIED],
  ['created_by_user_id', OTHER_USER],
  ['created_by_app_id', forged.appId],
  ['created_by_app_version', forged.appVersion],
  ['created_by_db_role', forged.dbRole],
  ['deleted_at', SUPPLIED],
  ['deleted_by_user_id', OTHER_USER],
  ['deleted_by_app_id', forged.appId],
  ['deleted_by_app_version', forged.appVersion],
  ['deleted_by_db_role', forged.dbRole],
];

test.each(SUPPLIED_VALUES)(`an insert that supplies %s is refused (critique R6-C3, seed ${SEED})`, async (name, supplied) => {
  await expect(statement(writer, drizzleSql`INSERT INTO ${soft} (${labelColumn}, ${identifier(name)}) VALUES (${value()}, ${supplied})`)).rejects.toMatchObject({ code: '42501' });
});

test(`an insert records the context and the executing login's group (seed ${SEED})`, async () => {
  const row = await readSoft(await insertSoft(writer));
  expect(row).toMatchObject({
    created_by_user_id: USER.userId,
    created_by_app_id: USER.appId,
    created_by_app_version: USER.appVersion,
    created_by_db_role: WRITER,
    deleted_at: null,
    deleted_by_db_role: null,
  });
});

test(`even the owning migrator cannot supply identity values: they are overwritten (critique R4-C6, seed ${SEED})`, async () => {
  const [id] = await asUser(migrator, USER, (tx) =>
    run(
      tx,
      drizzleSql`INSERT INTO ${soft} (${labelColumn}, created_at, created_by_user_id, created_by_db_role, deleted_at)
          VALUES (${value()}, ${SUPPLIED}, ${OTHER_USER}, ${forged.dbRole}, ${SUPPLIED}) RETURNING id::text AS id`,
      (row) => insertedId.parse(row),
    ),
  );
  if (id === undefined) {throw new Error('the insert returned no id');}
  const row = await readSoft(id);
  expect(row.created_at.toISOString()).not.toBe(new Date(SUPPLIED).toISOString());
  expect(row).toMatchObject({ created_by_user_id: USER.userId, created_by_db_role: migratorLoginName, deleted_at: null });
});

test(`a soft delete records the context user, app, version, and the executing login (seed ${SEED})`, async () => {
  const id = await insertSoft(writer);
  await statement(writer, drizzleSql`UPDATE ${soft} SET deleted_at = ${SUPPLIED} WHERE id = ${id}::bigint`, DELETER);
  const row = await readSoft(id);
  expect(row.deleted_at?.toISOString()).not.toBe(new Date(SUPPLIED).toISOString());
  expect(row).toMatchObject({
    deleted_by_user_id: DELETER.userId,
    deleted_by_app_id: DELETER.appId,
    deleted_by_app_version: DELETER.appVersion,
    deleted_by_db_role: WRITER,
  });
});

test(`a repeat soft delete and an undelete are refused (seed ${SEED})`, async () => {
  const id = await insertSoft(writer);
  const softDelete = drizzleSql`UPDATE ${soft} SET deleted_at = now() WHERE id = ${id}::bigint`;
  await statement(writer, softDelete);
  await expect(statement(writer, softDelete)).rejects.toMatchObject({ code: '42501' });
  await expect(statement(writer, drizzleSql`UPDATE ${soft} SET deleted_at = NULL WHERE id = ${id}::bigint`)).rejects.toMatchObject({ code: '42501' });
});

test(`the writer cannot set a deleted column directly (seed ${SEED})`, async () => {
  const id = await insertSoft(writer);
  await expect(statement(writer, drizzleSql`UPDATE ${soft} SET deleted_by_user_id = ${OTHER_USER} WHERE id = ${id}::bigint`)).rejects.toMatchObject({ code: '42501' });
});

// History is read the way the audit trail (T056) reads it: through the change tables' Drizzle objects, as the audit group
const qb = new QueryBuilder();

const changeRow = z.object({
  id: z.string(),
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

async function insertOwned(entered: string, trace: string, span?: string, identity = USER): Promise<string> {
  const [id] = await asUser(
    writer,
    identity,
    (tx) => run(tx, drizzleSql`INSERT INTO ${owned} (${measureColumn}) VALUES (${entered}) RETURNING id::text AS id`, (row) => insertedId.parse(row)),
    trace,
    span,
  );
  if (id === undefined) {throw new Error('the insert returned no id');}
  return id;
}

function changeRows(id: string) {
  return auditor.transaction((tx) =>
    run(tx, qb.select().from(ownedChanges).where(eq(ownedChanges.recordId, BigInt(id))).orderBy(ownedChanges.id), (row) => changeRow.parse(row)),
  );
}

test(`an insert writes one created change carrying the trace id (seed ${SEED})`, async () => {
  const trace = traceId();
  const entered = measureValue();
  const id = await insertOwned(entered, trace);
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
    created_by_db_role: WRITER,
  });
  // Every value is stored as text, so the decimal keeps its exact form
  expect(change?.after).toMatchObject({ id, [measure.name]: entered, owner_user_id: USER.userId, deleted_at: null });
});

test(`a span id in the context lands on the change row (seed ${SEED})`, async () => {
  const span = randomBytes(8).toString('hex');
  const [change] = await changeRows(await insertOwned(measureValue(), traceId(), span));
  expect(change?.span_id).toBe(span);
});

test(`an invalid span id refuses the insert (seed ${SEED})`, async () => {
  await expect(insertOwned(measureValue(), traceId(), names.word())).rejects.toMatchObject({ code: '23514' });
});

test(`a soft delete writes a soft_deleted change with the full after image and its own trace (critique R7-C10, seed ${SEED})`, async () => {
  const entered = measureValue();
  const id = await insertOwned(entered, traceId());
  const trace = traceId();
  await asUser(writer, USER, (tx) => run(tx, drizzleSql`UPDATE ${owned} SET deleted_at = now() WHERE id = ${id}::bigint`, (row) => row), trace);
  const [, deleted] = await changeRows(id);
  expect(deleted).toMatchObject({ kind: 'soft_deleted', trace_id: trace, created_by_db_role: WRITER });
  expect(deleted?.before).toMatchObject({ deleted_at: null, [measure.name]: entered });
  expect(deleted?.after).toMatchObject({
    [measure.name]: entered,
    deleted_by_user_id: USER.userId,
    deleted_by_app_id: USER.appId,
    deleted_by_db_role: WRITER,
  });
  expect(deleted?.after['deleted_at']).not.toBeNull();
});

test(`an insert without a trace id is refused (critique R6-C4, seed ${SEED})`, async () => {
  const settings = { 'ctx.user_id': USER.userId, 'ctx.app_id': USER.appId, 'ctx.app_version': USER.appVersion };
  await expect(withSettings(writer, settings, (tx) => run(tx, drizzleSql`INSERT INTO ${owned} (${measureColumn}) VALUES (${measureValue()})`, (row) => row))).rejects.toThrow();
});

/** What sys.refuse_change() raises for `op` on `target`: the message names the table, which no other refusal does (#148). */
function refusedBy(op: string, target: PgTable): { code: string; message: string } {
  const { schema = 'public', name } = getTableConfig(target);
  return { code: '42501', message: `${op} on ${schema}.${name} is refused: rows are append-only` };
}

const rowCount = z.object({ n: z.number() }).transform((row) => row.n);

/** The rows of `target`, counted by the audit reader, which reads every user's rows of the tables granted to it. */
async function auditedRows(target: PgTable): Promise<number> {
  const [n] = await auditor.transaction((tx) => run(tx, drizzleSql`SELECT count(*)::integer AS n FROM ${target}`, (row) => rowCount.parse(row)));
  if (n === undefined) {throw new Error('the count returned no row');}
  return n;
}

const forceRow = z.object({ force: z.boolean() }).transform((row) => row.force);

/** Whether `target` forces row-level security, read from the catalog. */
async function forcesRowSecurity(target: PgTable): Promise<boolean> {
  const { schema = 'public', name } = getTableConfig(target);
  const [force] = await auditor.transaction((tx) =>
    run(
      tx,
      drizzleSql`SELECT c.relforcerowsecurity AS force FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = ${schema} AND c.relname = ${name}`,
      (row) => forceRow.parse(row),
    ),
  );
  if (force === undefined) {throw new Error(`${schema}.${name} is not in the catalog`);}
  return force;
}

// Each refusal below is the refusal trigger's: its message names the table, which a privilege or foreign key refusal
// would not (#148)
test(`the owning migrator is refused DELETE on a record table by the refusal trigger, and the row stays (critique R7-C2, #148, seed ${SEED})`, async () => {
  const id = await insertSoft(writer);
  await expect(statement(migrator, drizzleSql`DELETE FROM ${soft}`, MIGRATION)).rejects.toMatchObject(refusedBy('DELETE', soft));
  expect((await readSoft(id)).deleted_at).toBeNull();
});

// TRUNCATE only on change tables, which no foreign key references, so a reference cannot refuse it first
const changeRefusals: [string, string, PgTable, SQL][] = [
  ['DELETE on a change table', 'DELETE', softChanges, drizzleSql`DELETE FROM ${softChanges}`],
  ['UPDATE on a change table', 'UPDATE', softChanges, drizzleSql`UPDATE ${softChanges} SET kind = 'created'`],
  ['TRUNCATE on a change table', 'TRUNCATE', softChanges, drizzleSql`TRUNCATE ${softChanges}`],
  ['TRUNCATE on a user-data change table', 'TRUNCATE', ownedChanges, drizzleSql`TRUNCATE ${ownedChanges}`],
];

test.each(changeRefusals)(`the owning migrator is refused %s by the refusal trigger, and the rows stay (critique R7-C2, #148, seed ${SEED})`, async (_what, op, target, refused) => {
  await insertSoft(writer);
  await insertOwned(measureValue(), traceId());
  const before = await auditedRows(target);
  expect(before).toBeGreaterThan(0);
  await expect(statement(migrator, refused, MIGRATION)).rejects.toMatchObject(refusedBy(op, target));
  expect(await auditedRows(target)).toBe(before);
});

// Forced row-level security gives the owning migrator no policy, so its DELETE or UPDATE on a user-data table matches
// no row and succeeds without running a row trigger. Lifting FORCE in the refused statement's transaction lets the
// owner see the rows; the refusal rolls the lift back with it
const forcedRefusals: [string, string, PgTable, SQL][] = [
  ['DELETE on a user-data record table', 'DELETE', owned, drizzleSql`DELETE FROM ${owned}`],
  ['DELETE on a user-data change table', 'DELETE', ownedChanges, drizzleSql`DELETE FROM ${ownedChanges}`],
  ['UPDATE on a user-data change table', 'UPDATE', ownedChanges, drizzleSql`UPDATE ${ownedChanges} SET kind = 'created'`],
];

test.each(forcedRefusals)(`the owning migrator, seeing the rows, is refused %s by the refusal trigger, and FORCE stays (#148, seed ${SEED})`, async (_what, op, target, refused) => {
  await insertOwned(measureValue(), traceId());
  const before = await auditedRows(target);
  expect(before).toBeGreaterThan(0);
  const lifted = asUser(migrator, MIGRATION, async (tx) => {
    await run(tx, drizzleSql`ALTER TABLE ${target} NO FORCE ROW LEVEL SECURITY`, (row) => row);
    return run(tx, refused, (row) => row);
  });
  await expect(lifted).rejects.toMatchObject(refusedBy(op, target));
  expect(await auditedRows(target)).toBe(before);
  expect(await forcesRowSecurity(target)).toBe(true);
});

test(`history of a shared table is readable through changesOf by the audit reader (seed ${SEED})`, async () => {
  const id = await insertSoft(writer);
  const rows = await auditor.transaction((tx) =>
    run(tx, qb.select({ kind: softChanges.kind }).from(softChanges).where(eq(softChanges.recordId, BigInt(id))), (row) => z.object({ kind: z.string() }).parse(row)),
  );
  expect(rows).toEqual([{ kind: 'created' }]);
});

test(`an update of a measure fills the update columns and writes an updated change with both images (seed ${SEED})`, async () => {
  const [before, after] = [measureValue(), measureValue()];
  const id = await insertOwned(before, traceId());
  const trace = traceId();
  await asUser(writer, USER, (tx) => run(tx, drizzleSql`UPDATE ${owned} SET ${measureColumn} = ${after} WHERE id = ${id}::bigint`, (row) => row), trace);
  const [, updated, ...more] = await changeRows(id);
  expect(more).toEqual([]);
  expect(updated).toMatchObject({ kind: 'updated', trace_id: trace, created_by_user_id: USER.userId, created_by_db_role: WRITER });
  expect(updated?.before).toMatchObject({ [measure.name]: before, updated_at: null });
  expect(updated?.after).toMatchObject({
    [measure.name]: after,
    updated_by_user_id: USER.userId,
    updated_by_app_id: USER.appId,
    updated_by_app_version: USER.appVersion,
    updated_by_db_role: WRITER,
  });
  expect(updated?.after['updated_at']).not.toBeNull();
});

test(`a change to an identity column is refused, even for the owning migrator, and nothing changes (seed ${SEED})`, async () => {
  const id = await insertSoft(writer);
  await expect(statement(migrator, drizzleSql`UPDATE ${soft} SET created_by_app_id = ${forged.appId} WHERE id = ${id}::bigint`, MIGRATION)).rejects.toMatchObject({
    code: '0A000',
  });
  expect((await readSoft(id)).created_by_app_id).toBe(USER.appId);
});

test(`a reader reads the changes to the acting user's records only (seed ${SEED})`, async () => {
  await insertOwned(measureValue(), traceId());
  await insertOwned(measureValue(), traceId(), undefined, DELETER);
  const owners = await asUser(reader, USER, (tx) =>
    run(tx, drizzleSql`SELECT owner_user_id::text AS owner FROM ${ownedChanges}`, (row) => z.object({ owner: z.string() }).parse(row).owner),
  );
  expect(owners.length).toBeGreaterThan(0);
  expect(new Set(owners)).toEqual(new Set([USER.userId]));
});

// The record id column is named after the singular record; it is the one key of a change row
test(`a change row names its record by the record id column (seed ${SEED})`, async () => {
  const id = await insertOwned(measureValue(), traceId());
  const recordColumn = columnOf(ownedChanges, 'recordId').name;
  const [found] = await auditor.transaction((tx) =>
    run(tx, drizzleSql`SELECT ${identifier(recordColumn)}::text AS record FROM ${ownedChanges} WHERE ${identifier(recordColumn)} = ${id}::bigint`, (row) =>
      z.object({ record: z.string() }).parse(row),
    ),
  );
  expect(found).toEqual({ record: id });
});
