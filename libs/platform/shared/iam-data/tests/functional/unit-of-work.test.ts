import { randomBytes, randomUUID } from 'node:crypto';
import { rm } from 'node:fs/promises';
import { getTableName, sql as drizzleSql, type SQL } from 'drizzle-orm';
import type { PgColumnBuilderBase } from 'drizzle-orm/pg-core';
import {
  AUDIT_READER,
  baseOfGroup,
  bootstrapTenant,
  createDatabase,
  DatabaseQueryError,
  DB_MIGRATOR_BASE,
  groupName,
  loginName,
  migrate,
  roleBase,
  run,
  sql,
  tenantRoleNames,
  type Database,
  type Queryable,
} from 'platform-shared-postgres';
import { createTestTenant, type TenantLogin, type TestTenant } from 'tools-test-isolated/postgres';
import { openDataContext } from '../../src/context.ts';
import { bigint, changesOf, date, describeDomain, domain, table, text, uuid } from '../../src/helpers/index.ts';
import {
  groupsOf,
  iamDomain,
  LOCAL_USER_ID,
  orchestrationsOf,
  REQUIRED_EXTENSIONS,
  RequestContextError,
  SYSTEM_AUDIT_USER_ID,
  SYSTEM_DB_MIGRATE_USER_ID,
  withDataContext,
  withUnitOfWork,
  type Orchestration,
  type RequestContext,
} from '../../src/index.ts';
import { CONTEXT_READS, USER_NAME_READS } from '../../src/schema/reads.ts';
import { users } from '../../src/schema/users.ts';
import { columnOf, generatedNames } from './support/generated-domain.ts';
import { migrationFolder, schemaModule } from './support/schema-module.ts';

// T046 (#231, ADR 0070): the unit of work against PostgreSQL, through an orchestrator login for two generated domains
// beside iam: the login's rights, all-or-nothing writes, the group each write records, and a pooled connection after
// a failure. The users, apps and their ids are iam's own seeded rows.

const SEED = 1;
const names = generatedNames(SEED);
const identifier = (name: string) => drizzleSql.identifier(name);
const traceId = (): string => randomBytes(16).toString('hex');
const MIGRATION = { userId: SYSTEM_DB_MIGRATE_USER_ID, appId: 'platform-db-migrate-app', appVersion: '0.1.0' };
const context = (overrides: Partial<RequestContext> = {}): RequestContext => ({
  userId: LOCAL_USER_ID,
  appId: 'platform-chat-app',
  appVersion: '1.2.3',
  traceId: traceId(),
  ...overrides,
});
// A value of its own for each write, so each check reads back only the rows it wrote
let written = 0;
const value = () => {
  written += 1;
  return `${names.word()}${written}`;
};

// A user's records, written by a create action whose maxDate rule names the dated column; the writer may update, so
// the trigger's unchanged-date guard is tested too. Its writer opens request contexts and reads back each record it
// adds, whose owner shows as a user name, so it is granted the iam columns the check and that name read (ADR 0073)
const recordsName = names.domain();
const RECORDS_WRITER = groupName(roleBase(recordsName, 'writer'));
const records = domain(recordsName, { dependsOn: ['iam'], reads: { [RECORDS_WRITER]: [...CONTEXT_READS, ...USER_NAME_READS] } });
const [body, dated] = [names.column(), names.column()];
const [addRecord, logEvent] = [names.action(), names.action()];
const recordTableName = names.table();
const recordColumns: Record<string, PgColumnBuilderBase> = {
  id: bigint('id', { mode: 'bigint' }).primaryKey().generatedAlwaysAsIdentity(),
  [body.key]: text(body.name).notNull(),
  [dated.key]: date(dated.name),
};
const recordTable = table(records, recordTableName, {
  kind: 'user-data',
  owner: () => users.id,
  grants: { [RECORDS_WRITER]: ['select', 'insert', 'update'], [AUDIT_READER]: ['select'] },
  columns: recordColumns,
  actions: [{ name: addRecord, kind: 'create', rules: [{ field: dated.key, kind: 'maxDate', bound: 'today' }] }],
});
const recordChanges = changesOf(recordTable);

// Append-only rows only server code writes, by a system-create action; a label repeats for one owner only by failing
// its unique key, which is how a test makes a second item fail
const eventsName = names.domain();
const EVENTS_WRITER = groupName(roleBase(eventsName, 'writer'));
const events = domain(eventsName, { dependsOn: ['iam'], reads: { [EVENTS_WRITER]: CONTEXT_READS } });
const label = names.column();
const eventTableName = names.table();
const eventColumns: Record<string, PgColumnBuilderBase> = {
  id: uuid('id').primaryKey().defaultRandom(),
  [label.key]: text(label.name).notNull(),
  traceId: text('trace_id').notNull(),
  spanId: text('span_id'),
};
const eventTable = table(events, eventTableName, {
  kind: 'user-data',
  owner: () => users.id,
  appendOnly: true,
  grants: { [EVENTS_WRITER]: ['insert'], [AUDIT_READER]: ['select'] },
  columns: eventColumns,
  unique: [['ownerUserId', label.key]],
  actions: [{ name: logEvent, kind: 'system-create' }],
});

const bodyColumn = identifier(columnOf(recordTable, body.key).name);
const datedColumn = identifier(columnOf(recordTable, dated.key).name);
const labelColumn = identifier(columnOf(eventTable, label.key).name);

let tenant: TestTenant;
let orchestration: Orchestration;
let migrator: Database;
let orchestrator: Database;
let auditor: Database;
const folders: string[] = [];

function loginOf(base: string): TenantLogin {
  const found = tenant.logins[base];
  if (found === undefined) {throw new Error(`the test tenant lacks the ${base} login`);}
  return found;
}

beforeAll(async () => {
  const recordsModule = schemaModule(records, { [recordTableName]: recordTable, recordChanges });
  const eventsModule = schemaModule(events, { [eventTableName]: eventTable });
  const recordsFolder = await migrationFolder(records, recordsModule);
  const eventsFolder = await migrationFolder(events, eventsModule);
  folders.push(recordsFolder, eventsFolder);
  const domains = [iamDomain, describeDomain(records, recordsFolder, recordsModule), describeDomain(events, eventsFolder, eventsModule)];
  const [found] = orchestrationsOf(domains, [[recordsName, eventsName]]);
  if (found === undefined) {throw new Error('no orchestration for the generated domains');}
  orchestration = found;
  tenant = await createTestTenant({ groups: groupsOf(domains), orchestrations: [orchestration], bootstrap: bootstrapTenant, names: tenantRoleNames });
  migrator = createDatabase(loginOf(DB_MIGRATOR_BASE));
  orchestrator = createDatabase(loginOf(orchestration.base));
  auditor = createDatabase(loginOf(baseOfGroup(AUDIT_READER)));
  for (const described of domains) {
    await migrate(migrator, { folder: described.migrations, domain: described.name, identity: { ...MIGRATION, traceId: traceId() }, extensions: REQUIRED_EXTENSIONS });
  }
});

afterAll(async () => {
  for (const db of [auditor, orchestrator, migrator]) {await db.close();}
  await tenant.drop();
  for (const folder of folders) {await rm(folder, { recursive: true, force: true });}
});

async function rejectionOf(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('expected the promise to reject');
}

/** Rows as the audit app reads them: every row and change row, whoever owns it. */
function audited(statement: SQL): Promise<unknown[]> {
  const audit = { userId: SYSTEM_AUDIT_USER_ID, appId: 'platform-audit-app', appVersion: '0.1.0', traceId: traceId() };
  return withDataContext(auditor, audit, (tx) => run(tx, statement, (row) => row));
}

const countOf = (statement: SQL) => audited(drizzleSql`SELECT count(*)::int AS n FROM (${statement}) AS found`);
const switchTo = (tx: Queryable, role: string) => tx.query(sql`SELECT set_config('role', ${role}, true) AS role`, (row) => row);

describe(`the orchestrator login (seed ${SEED})`, () => {
  it('is refused a write before it switches to a writer group, and again after it switches back', async () => {
    const direct = () => run(orchestrator, drizzleSql`INSERT INTO ${recordTable} (${bodyColumn}) VALUES (${value()})`, (row) => row);
    const before = await rejectionOf(direct());
    expect(before).toBeInstanceOf(DatabaseQueryError);
    expect(before).toMatchObject({ code: '42501' });
    // set_config('role', ..., true) is SET LOCAL ROLE with the name as a parameter; 'none' is SET LOCAL ROLE NONE
    const after = await rejectionOf(
      orchestrator.transaction(async (tx) => {
        await switchTo(tx, RECORDS_WRITER);
        await switchTo(tx, 'none');
        await run(tx, drizzleSql`INSERT INTO ${recordTable} (${bodyColumn}) VALUES (${value()})`, (row) => row);
      }),
    );
    expect(after).toBeInstanceOf(DatabaseQueryError);
    expect(after).toMatchObject({ code: '42501' });
  });
});

describe(`withUnitOfWork (seed ${SEED})`, () => {
  it('commits every item, each recorded as its own writer group, with the context trace', async () => {
    const ctx = context();
    const [recordValue, eventValue] = [value(), value()];
    const rows = await withUnitOfWork(orchestrator, ctx, [
      { action: addRecord, values: { [body.key]: recordValue } },
      { action: logEvent, values: { [label.key]: eventValue } },
    ]);
    expect(rows).toHaveLength(2);
    expect(rows[1]).toBeUndefined();
    expect(await audited(drizzleSql`SELECT created_by_db_role AS role FROM ${recordTable} WHERE ${bodyColumn} = ${recordValue}`)).toEqual([{ role: RECORDS_WRITER }]);
    expect(await audited(drizzleSql`SELECT kind, created_by_db_role AS role FROM ${recordChanges} WHERE trace_id = ${ctx.traceId}`)).toEqual([
      { kind: 'created', role: RECORDS_WRITER },
    ]);
    expect(await audited(drizzleSql`SELECT created_by_db_role AS role, trace_id FROM ${eventTable} WHERE ${labelColumn} = ${eventValue}`)).toEqual([
      { role: EVENTS_WRITER, trace_id: ctx.traceId },
    ]);
  });

  it('writes nothing when a later item fails', async () => {
    const taken = value();
    await withUnitOfWork(orchestrator, context(), [{ action: logEvent, values: { [label.key]: taken } }]);
    const ctx = context();
    const recordValue = value();
    const failed = await rejectionOf(
      withUnitOfWork(orchestrator, ctx, [
        { action: addRecord, values: { [body.key]: recordValue } },
        { action: logEvent, values: { [label.key]: taken } },
      ]),
    );
    expect(failed).toBeInstanceOf(DatabaseQueryError);
    expect(failed).toMatchObject({ code: '23505' });
    expect(await countOf(drizzleSql`SELECT 1 FROM ${recordTable} WHERE ${bodyColumn} = ${recordValue}`)).toEqual([{ n: 0 }]);
    expect(await countOf(drizzleSql`SELECT 1 FROM ${recordChanges} WHERE trace_id = ${ctx.traceId}`)).toEqual([{ n: 0 }]);
  });

  it('leaves a pooled connection as the login with no role after a failure, since the rollback ends the switch', async () => {
    const single = createDatabase({ ...loginOf(orchestration.base), maxConnections: 1 });
    const pooled = value();
    try {
      await withUnitOfWork(single, context(), [{ action: logEvent, values: { [label.key]: pooled } }]);
      await expect(withUnitOfWork(single, context(), [{ action: logEvent, values: { [label.key]: pooled } }])).rejects.toMatchObject({ code: '23505' });
      expect(await single.query(sql`SELECT current_user AS who, current_setting('role') AS role`, (row) => row)).toEqual([
        { who: loginName(tenant.name, orchestration.base), role: 'none' },
      ]);
    } finally {
      await single.close();
    }
  });

  it('refuses a user who does not exist, and writes nothing', async () => {
    const recordValue = value();
    await expect(withUnitOfWork(orchestrator, context({ userId: randomUUID() }), [{ action: addRecord, values: { [body.key]: recordValue } }])).rejects.toBeInstanceOf(
      RequestContextError,
    );
    expect(await countOf(drizzleSql`SELECT 1 FROM ${recordTable} WHERE ${bodyColumn} = ${recordValue}`)).toEqual([{ n: 0 }]);
  });
});

// T038, #228: the create action's maxDate rule as the table's validate trigger, written past every server check. Each
// date comes from now() in the same transaction as the trigger's, so no case depends on the time of day; Kiritimati
// (UTC+14) and Pago Pago (UTC-11) are 25 hours apart, so today far east is always after today far west.
describe(`an action's maxDate rule in the database (seed ${SEED})`, () => {
  const EAST = 'Pacific/Kiritimati';
  const WEST = 'Pacific/Pago_Pago';
  const REFUSAL = { code: '23514', constraint: `${getTableName(recordTable)}_${columnOf(recordTable, dated.key).name}_max_date` };

  // A write straight to the table as its writer, with the context the triggers read
  function asWriter<T>(timeZone: string | undefined, work: (tx: Queryable) => Promise<T>): Promise<T> {
    return orchestrator.transaction(async (tx) => {
      await switchTo(tx, RECORDS_WRITER);
      await openDataContext(tx, context(timeZone === undefined ? {} : { timeZone }));
      return work(tx);
    });
  }
  // Dated today in `zone`, plus `days`, by the transaction's clock
  const insertDated = (recordValue: string, zone: string, days = 0) => (tx: Queryable) =>
    run(tx, drizzleSql`INSERT INTO ${recordTable} (${bodyColumn}, ${datedColumn}) VALUES (${recordValue}, (now() AT TIME ZONE ${zone}::text)::date + ${days}::int)`, (row) => row);

  it("takes today in the session's time zone and refuses a later date", async () => {
    await asWriter(WEST, insertDated(value(), WEST));
    expect(await rejectionOf(asWriter(WEST, insertDated(value(), EAST)))).toMatchObject(REFUSAL);
  });

  it('takes today in UTC when the session names no time zone', async () => {
    await asWriter(undefined, insertDated(value(), 'UTC'));
    expect(await rejectionOf(asWriter(undefined, insertDated(value(), 'UTC', 1)))).toMatchObject(REFUSAL);
  });

  it('lets an update that leaves a later date alone pass, and refuses one that sets a later date', async () => {
    const [first, second] = [value(), value()];
    await asWriter(EAST, insertDated(first, EAST));
    await asWriter(WEST, (tx) => run(tx, drizzleSql`UPDATE ${recordTable} SET ${bodyColumn} = ${second} WHERE ${bodyColumn} = ${first}`, (row) => row));
    expect(
      await rejectionOf(asWriter(WEST, (tx) => run(tx, drizzleSql`UPDATE ${recordTable} SET ${datedColumn} = ${datedColumn} + 1 WHERE ${bodyColumn} = ${second}`, (row) => row))),
    ).toMatchObject(REFUSAL);
  });
});
