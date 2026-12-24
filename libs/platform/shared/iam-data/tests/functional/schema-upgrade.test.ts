import { execFile } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sql as drizzleSql } from 'drizzle-orm';
import {
  AUDIT_READER,
  baseOfGroup,
  bootstrapTenant,
  createDatabase,
  DB_MIGRATOR_BASE,
  groupName,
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
import { REQUIRED_EXTENSIONS } from '../../src/index.ts';
import { generatedNames } from './support/generated-domain.ts';

// T059's proof (issue #140): a column added to a table that has rows, through schema sync and migrate(), keeps the
// rows, grants the new column, and records changes to it. The domain, tables and columns are generated.

const LIBRARY = fileURLToPath(new URL('../..', import.meta.url));
const SCHEMA_BIN = join(LIBRARY, 'node_modules/.bin/schema');
const HELPERS = join(LIBRARY, 'src/helpers/index.ts');

const SEED = 1;
const names = generatedNames(SEED);
const schemaName = names.domain();
const READER = groupName(roleBase(schemaName, 'reader'));
const WRITER = groupName(roleBase(schemaName, 'writer'));
const [usersName, recordsName] = [names.table(), names.table()];
const [body, added] = [names.column(), names.column()];
const recordName = recordsName.slice(0, -1);

/** A domain library's schema entry for the generated domain; v2 adds a column to the records, which have rows by then. */
function schemaModule(version: 1 | 2): string {
  // Names enter the module text as quoted strings, so the generated grants name the groups the tenant has
  const quoted = (name: string) => JSON.stringify(name);
  return [
    `import { bigint, changesOf, column, domain, domainHelperObjects, helperObjects, requiredTables, table, text, uuid } from ${quoted(HELPERS)};`,
    `const owner = domain(${quoted(schemaName)});`,
    'export const ownerSchema = owner.schema;',
    `export const users = table(owner, ${quoted(usersName)}, { kind: 'system', users: true, grants: { ${quoted(WRITER)}: ['select'] }, columns: { id: uuid('id').primaryKey() } });`,
    `export const records = table(owner, ${quoted(recordsName)}, {`,
    "  kind: 'user-data',",
    '  owner: () => users.id,',
    `  grants: { ${quoted(READER)}: ['select'], ${quoted(WRITER)}: ['select', 'insert', 'update'], ${quoted(AUDIT_READER)}: ['select'] },`,
    '  columns: {',
    "    id: bigint('id', { mode: 'bigint' }).primaryKey().generatedAlwaysAsIdentity(),",
    `    ${body.key}: text(${quoted(body.name)}).notNull(),`,
    // The added column is searchable and body is not, so v2 adds the matcher's index and the readers' USAGE on sys
    ...(version === 2 ? [`    ${added.key}: column(text(${quoted(added.name)}), { searchable: true }),`] : []),
    '  },',
    '});',
    'export const userChanges = changesOf(users);',
    'export const recordChanges = changesOf(records);',
    'export { domainHelperObjects, helperObjects, requiredTables };',
    '',
  ].join('\n');
}

const MIGRATION = { userId: randomUUID(), appId: `${names.word()}-${names.word()}`, appVersion: '0.1.0' };
const WRITER_USER = randomUUID();
const traceId = () => randomBytes(16).toString('hex');
const app = { appId: `${names.word()}-${names.word()}`, appVersion: '1.0.0' };
const context = (userId: string) => ({ 'ctx.user_id': userId, 'ctx.app_id': app.appId, 'ctx.app_version': app.appVersion, 'ctx.trace_id': traceId() });
// A table of a generated schema, quoted as identifiers
const inSchema = (schema: string, name: string) => drizzleSql`${drizzleSql.identifier(schema)}.${drizzleSql.identifier(name)}`;
const qualified = (name: string) => inSchema(schemaName, name);
const table = qualified(recordsName);
const changes = qualified(`${recordName}_changes`);
const [bodyColumn, addedColumn] = [drizzleSql.identifier(body.name), drizzleSql.identifier(added.name)];

// The lookup proof (issue #120): an existing lookup's rows added, changed, and retired through schema sync and
// migrate(), each change recorded with the migration's identity. A second generated domain in its own library, so the
// first test's migrations stay as they are.
const lookupSchema = names.domain();
const [lookupUsersName, lookupName] = [names.table(), names.table()];
const label = names.column();
const lookupRow = (index: number) => ({ key: `${names.word()}${index}`, value: `${names.word()}${index}` });
const [kept, renamed, retired, addedRow] = [lookupRow(0), lookupRow(1), lookupRow(2), lookupRow(3)];
const renamedTo = { key: renamed.key, value: `${names.word()}4` };

/** The second domain's schema entry: v1 has only its users, v2 adds the lookup, v3 changes the lookup's rows. */
function lookupModule(version: 1 | 2 | 3): string {
  const quoted = (name: string) => JSON.stringify(name);
  const rows = version === 2 ? [kept, renamed, retired] : [kept, renamedTo, addedRow];
  return [
    `import { changesOf, domain, domainHelperObjects, helperObjects, lookup, lookupRows, lookupSql, requiredTables, table, text, uuid } from ${quoted(HELPERS)};`,
    `const owner = domain(${quoted(lookupSchema)});`,
    'export const ownerSchema = owner.schema;',
    `export const users = table(owner, ${quoted(lookupUsersName)}, { kind: 'system', users: true, grants: { ${quoted(READER)}: ['select'] }, columns: { id: uuid('id').primaryKey() } });`,
    'export const userChanges = changesOf(users);',
    ...(version === 1
      ? []
      : [
          `export const kinds = lookup(owner, ${quoted(lookupName)}, {`,
          `  columns: { id: text('id').primaryKey(), ${label.key}: text(${quoted(label.name)}).notNull() },`,
          `  value: ${quoted(label.key)},`,
          `  values: ${JSON.stringify(rows)},`,
          `  grants: { ${quoted(READER)}: ['select'] },`,
          '});',
          'export const kindChanges = changesOf(kinds);',
        ]),
    'export { domainHelperObjects, helperObjects, lookupRows, lookupSql, requiredTables };',
    '',
  ].join('\n');
}

let library: string;
let lookupLibrary: string;
let tenant: TestTenant;
let migrator: Database;
let writer: Database;
let auditor: Database;

function sync(cwd = library): Promise<{ code: number; output: string }> {
  return new Promise((resolve) => {
    execFile(SCHEMA_BIN, ['sync'], { cwd }, (error, stdout, stderr) => {
      resolve({ code: error === null ? 0 : typeof error.code === 'number' ? error.code : 1, output: `${stdout}${stderr}` });
    });
  });
}

async function migrateAll(): Promise<readonly string[]> {
  const report = await migrate(migrator, {
    folder: join(library, 'migrations'),
    domain: schemaName,
    identity: { ...MIGRATION, traceId: traceId() },
    extensions: REQUIRED_EXTENSIONS,
  });
  return report.applied;
}

const as = <T>(db: Database, userId: string, work: (tx: Queryable) => Promise<T>) => withSettings(db, context(userId), work);

beforeAll(async () => {
  library = await mkdtemp(join(tmpdir(), 'schema-upgrade-'));
  await mkdir(join(library, 'src/schema'), { recursive: true });
  lookupLibrary = await mkdtemp(join(tmpdir(), 'schema-upgrade-lookup-'));
  await mkdir(join(lookupLibrary, 'src/schema'), { recursive: true });
  tenant = await createTestTenant({ groups: [READER, WRITER, AUDIT_READER], bootstrap: bootstrapTenant, names: tenantRoleNames });
  const migratorLogin = tenant.logins[DB_MIGRATOR_BASE];
  const writerLogin = tenant.logins[baseOfGroup(WRITER)];
  const auditLogin = tenant.logins[baseOfGroup(AUDIT_READER)];
  if (migratorLogin === undefined || writerLogin === undefined || auditLogin === undefined) {throw new Error('the test tenant lacks a login');}
  migrator = createDatabase(migratorLogin);
  writer = createDatabase(writerLogin);
  auditor = createDatabase(auditLogin);
});

afterAll(async () => {
  await auditor.close();
  await writer.close();
  await migrator.close();
  await tenant.drop();
  await rm(library, { recursive: true, force: true });
  await rm(lookupLibrary, { recursive: true, force: true });
});

test(`a column added to a table with rows keeps the rows, grants the column, and records its changes (seed ${SEED})`, { timeout: 120_000 }, async () => {
  // The first file names every table it creates, in name order (ADR 0046)
  const [firstTable, secondTable] = [recordsName, usersName].sort();
  const created = `0000_create_${schemaName}_${firstTable}_and_${secondTable}_tables.sql`;
  const [first, later] = [names.word(), names.word()];
  await writeFile(join(library, 'src/schema/index.ts'), schemaModule(1));
  expect((await sync()).code).toBe(0);
  expect(await migrateAll()).toEqual([created]);
  // One statement, so the migration user's row can name itself as its creator
  await as(migrator, MIGRATION.userId, (tx) =>
    run(tx, drizzleSql`INSERT INTO ${qualified(usersName)} (id) VALUES (${MIGRATION.userId}::uuid), (${WRITER_USER}::uuid)`, (row) => row),
  );
  await as(writer, WRITER_USER, (tx) => run(tx, drizzleSql`INSERT INTO ${table} (${bodyColumn}) VALUES (${first})`, (row) => row));

  await writeFile(join(library, 'src/schema/index.ts'), schemaModule(2));
  const synced = await sync();
  expect(synced.code, synced.output).toBe(0);
  // The column and its search index: a changed column list and a changed table, so the name says both (ADR 0046)
  const file = `0001_add_${added.name}_column_to_${schemaName}_${recordsName}_table_and_alter_${schemaName}_${recordsName}_table.sql`;
  expect((await readdir(join(library, 'migrations'))).filter((name) => name.endsWith('.sql'))).toEqual([created, file]);
  const text = await readFile(join(library, 'migrations', file), 'utf8');
  const quotedTable = `"${schemaName}"."${recordsName}"`;
  expect(text).toContain(`ALTER TABLE ${quotedTable} ADD COLUMN "${added.name}" text;`);
  expect(text).toContain(`CREATE INDEX "${recordsName}_${added.name}_trgm" ON ${quotedTable} USING gin ("${added.name}" sys.gin_trgm_ops);`);
  // Only what the column changes: the update and change-record functions, which list the columns, the writer's grants,
  // and USAGE on sys for the table's readers, now that it has a searchable column (ADR 0099), in the helpers' key order
  const helpers = text.slice(text.indexOf('-- Helper objects'));
  const statementStarts = ['CREATE', 'GRANT', 'REVOKE', 'DROP', 'ALTER'];
  expect(helpers.split('\n').filter((line) => statementStarts.some((start) => line.startsWith(start)))).toEqual([
    `CREATE OR REPLACE FUNCTION "${schemaName}"."${recordsName}_set_updated"() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$`,
    `CREATE OR REPLACE FUNCTION "${schemaName}"."${recordName}_record_change"() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$`,
    `GRANT INSERT ("${added.name}") ON ${quotedTable} TO "${WRITER}";`,
    `GRANT UPDATE ("${added.name}") ON ${quotedTable} TO "${WRITER}";`,
    ...[AUDIT_READER, READER, WRITER].sort((a, b) => a.localeCompare(b)).map((role) => `GRANT USAGE ON SCHEMA "sys" TO "${role}";`),
  ]);

  expect(await migrateAll()).toEqual([file]);
  const stored = z.object({ id: z.string(), body: z.string(), added: z.null() });
  const rows = await as(writer, WRITER_USER, (tx) =>
    run(tx, drizzleSql`SELECT id::text AS id, ${bodyColumn} AS body, ${addedColumn} AS added FROM ${table}`, (row) => stored.parse(row)),
  );
  expect(rows.map((row) => row.body)).toEqual([first]);
  const [row] = rows;
  await as(writer, WRITER_USER, (tx) => run(tx, drizzleSql`UPDATE ${table} SET ${addedColumn} = ${later} WHERE id = ${row?.id ?? ''}::bigint`, (found) => found));
  const changed = z.object({ kind: z.string(), added: z.string().nullable() });
  const recorded = await as(auditor, WRITER_USER, (tx) =>
    run(tx, drizzleSql`SELECT kind, after->>${added.name} AS added FROM ${changes} ORDER BY id`, (found) => changed.parse(found)),
  );
  expect(recorded).toEqual([
    { kind: 'created', added: null },
    { kind: 'updated', added: later },
  ]);
});

test(`an existing lookup's rows added, changed, and retired by schema sync record each change as the migration (seed ${SEED})`, { timeout: 120_000 }, async () => {
  const migrateLookups = async (trace: string) =>
    (await migrate(migrator, { folder: join(lookupLibrary, 'migrations'), domain: lookupSchema, identity: { ...MIGRATION, traceId: trace }, extensions: REQUIRED_EXTENSIONS }))
      .applied;
  const writeVersion = (version: 1 | 2 | 3) => writeFile(join(lookupLibrary, 'src/schema/index.ts'), lookupModule(version));
  await writeVersion(1);
  expect((await sync(lookupLibrary)).code).toBe(0);
  await migrateLookups(traceId());
  // The rows' identity columns reference the domain's users, so the migration user exists before the lookup's seed
  await as(migrator, MIGRATION.userId, (tx) =>
    run(tx, drizzleSql`INSERT INTO ${inSchema(lookupSchema, lookupUsersName)} (id) VALUES (${MIGRATION.userId}::uuid)`, (row) => row),
  );
  await writeVersion(2);
  expect((await sync(lookupLibrary)).code).toBe(0);
  await migrateLookups(traceId());

  await writeVersion(3);
  const synced = await sync(lookupLibrary);
  expect(synced.code, synced.output).toBe(0);
  const upgrade = `0002_update_${lookupSchema}_${lookupName}_table_lookup.sql`;
  const upgradeTrace = traceId();
  expect(await migrateLookups(upgradeTrace)).toEqual([upgrade]);

  const byKey = (a: { key: string }, b: { key: string }) => a.key.localeCompare(b.key);
  const labelColumn = drizzleSql.identifier(label.name);
  const stored = z.object({ key: z.string(), value: z.string(), deleted: z.boolean(), updatedBy: z.string().nullable(), deletedBy: z.string().nullable() });
  const rows = await as(migrator, MIGRATION.userId, (tx) =>
    run(
      tx,
      drizzleSql`SELECT id AS key, ${labelColumn} AS value, deleted_at IS NOT NULL AS deleted, updated_by_user_id::text AS "updatedBy",
        deleted_by_user_id::text AS "deletedBy" FROM ${inSchema(lookupSchema, lookupName)}`,
      (row) => stored.parse(row),
    ),
  );
  const unchanged = { deleted: false, updatedBy: null, deletedBy: null };
  expect([...rows].sort(byKey)).toEqual(
    [
      { ...kept, ...unchanged },
      { ...renamedTo, ...unchanged, updatedBy: MIGRATION.userId },
      { ...retired, ...unchanged, deleted: true, deletedBy: MIGRATION.userId },
      { ...addedRow, ...unchanged },
    ].sort(byKey),
  );

  // The upgrade's statements in order: the soft delete, the update, then the insert, each as the migration
  const singular = lookupName.slice(0, -1);
  const change = z.object({ kind: z.string(), key: z.string(), before: z.string().nullable(), after: z.string(), by: z.string(), deletedAt: z.string().nullable() });
  const recorded = await as(migrator, MIGRATION.userId, (tx) =>
    run(
      tx,
      drizzleSql`SELECT kind, ${drizzleSql.identifier(`${singular}_id`)} AS key, before->>${label.name} AS before, after->>${label.name} AS after,
        created_by_user_id::text AS by, after->>'deleted_at' AS "deletedAt"
        FROM ${inSchema(lookupSchema, `${singular}_changes`)} WHERE trace_id = ${upgradeTrace} ORDER BY id`,
      (found) => change.parse(found),
    ),
  );
  expect(recorded.map(({ deletedAt, ...rest }) => ({ ...rest, deleted: deletedAt !== null }))).toEqual([
    { kind: 'soft_deleted', key: retired.key, before: retired.value, after: retired.value, by: MIGRATION.userId, deleted: true },
    { kind: 'updated', key: renamed.key, before: renamed.value, after: renamedTo.value, by: MIGRATION.userId, deleted: false },
    { kind: 'created', key: addedRow.key, before: null, after: addedRow.value, by: MIGRATION.userId, deleted: false },
  ]);
});
