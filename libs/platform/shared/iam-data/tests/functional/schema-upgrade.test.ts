import { execFile } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bootstrapTenant, createDatabase, migrate, sql, withSettings, type Database, type Queryable } from 'platform-shared-postgres';
import { createTestTenant, type TestTenant } from 'tools-test-isolated/postgres';
import { z } from 'zod';
import { REQUIRED_EXTENSIONS } from '../../src/index.ts';

// T059's proof (issue #140): a column added to a table that has rows, through schema sync and migrate(), keeps the
// rows, grants the new column, and records changes to it.

const LIBRARY = fileURLToPath(new URL('../..', import.meta.url));
const SCHEMA_BIN = join(LIBRARY, 'node_modules/.bin/schema');
const HELPERS = join(LIBRARY, 'src/helpers/index.ts');

/** A domain library's schema entry for the fxt domain; v2 adds `topic` to the notes, which have rows by then. */
function schemaModule(version: 1 | 2): string {
  return [
    `import { bigint, changesOf, domain, domainHelperObjects, helperObjects, requiredTables, table, text, uuid } from ${JSON.stringify(HELPERS)};`,
    "const fxt = domain('fxt');",
    'export const fxtSchema = fxt.schema;',
    "export const users = table(fxt, 'users', { kind: 'system', users: true, grants: { fxt_writer: ['select'] }, columns: { id: uuid('id').primaryKey() } });",
    "export const notes = table(fxt, 'notes', {",
    "  kind: 'user-data',",
    '  owner: () => users.id,',
    "  grants: { fxt_reader: ['select'], fxt_writer: ['select', 'insert', 'update'], audit_reader: ['select'] },",
    '  columns: {',
    "    id: bigint('id', { mode: 'bigint' }).primaryKey().generatedAlwaysAsIdentity(),",
    "    body: text('body').notNull(),",
    ...(version === 2 ? ["    topic: text('topic'),"] : []),
    '  },',
    '});',
    'export const userChanges = changesOf(users);',
    'export const noteChanges = changesOf(notes);',
    'export { domainHelperObjects, helperObjects, requiredTables };',
    '',
  ].join('\n');
}

const MIGRATION = { userId: randomUUID(), appId: 'platform-db-migrate-app', appVersion: '0.1.0' };
const WRITER = randomUUID();
const traceId = () => randomBytes(16).toString('hex');
const context = (userId: string) => ({ 'ctx.user_id': userId, 'ctx.app_id': 'platform-chat-app', 'ctx.app_version': '1.0.0', 'ctx.trace_id': traceId() });

let library: string;
let tenant: TestTenant;
let migrator: Database;
let writer: Database;
let auditor: Database;

function sync(): Promise<{ code: number; output: string }> {
  return new Promise((resolve) => {
    execFile(SCHEMA_BIN, ['sync'], { cwd: library }, (error, stdout, stderr) => {
      resolve({ code: error === null ? 0 : typeof error.code === 'number' ? error.code : 1, output: `${stdout}${stderr}` });
    });
  });
}

async function migrateAll(): Promise<readonly string[]> {
  const report = await migrate(migrator, {
    folder: join(library, 'migrations'),
    domain: 'fxt',
    identity: { ...MIGRATION, traceId: traceId() },
    extensions: REQUIRED_EXTENSIONS,
  });
  return report.applied;
}

const as = <T>(db: Database, userId: string, work: (tx: Queryable) => Promise<T>) => withSettings(db, context(userId), work);

beforeAll(async () => {
  library = await mkdtemp(join(tmpdir(), 'schema-upgrade-'));
  await mkdir(join(library, 'src/schema'), { recursive: true });
  tenant = await createTestTenant({ groups: ['fxt_reader', 'fxt_writer', 'audit_reader'], bootstrap: bootstrapTenant });
  const { migrator: migratorLogin, fxt_writer: writerLogin, audit_reader: auditLogin } = tenant.logins;
  if (migratorLogin === undefined || writerLogin === undefined || auditLogin === undefined) throw new Error('the test tenant lacks a login');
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
});

test('a column added to a table with rows keeps the rows, grants the column, and records its changes', { timeout: 120_000 }, async () => {
  await writeFile(join(library, 'src/schema/index.ts'), schemaModule(1));
  expect((await sync()).code).toBe(0);
  expect(await migrateAll()).toEqual(['0000_create_fxt_notes_and_users_tables.sql']);
  // One statement, so the migration user's row can name itself as its creator
  await as(migrator, MIGRATION.userId, (tx) => tx.execute(sql`INSERT INTO fxt.users (id) VALUES (${MIGRATION.userId}::uuid), (${WRITER}::uuid)`));
  await as(writer, WRITER, (tx) => tx.execute(sql`INSERT INTO fxt.notes (body) VALUES ('first note')`));

  await writeFile(join(library, 'src/schema/index.ts'), schemaModule(2));
  const synced = await sync();
  expect(synced.code, synced.output).toBe(0);
  // The column and its search index: a changed column list and a changed table, so the name says both (ADR 0046)
  const file = '0001_add_topic_column_to_fxt_notes_table_and_alter_fxt_notes_table.sql';
  expect((await readdir(join(library, 'migrations'))).filter((name) => name.endsWith('.sql'))).toEqual(['0000_create_fxt_notes_and_users_tables.sql', file]);
  const text = await readFile(join(library, 'migrations', file), 'utf8');
  expect(text).toContain('ALTER TABLE "fxt"."notes" ADD COLUMN "topic" text;');
  expect(text).toContain('CREATE INDEX "notes_topic_trgm" ON "fxt"."notes" USING gin ("topic" sys.gin_trgm_ops);');
  // Only what topic changes: the update and change-record functions, which list the columns, and the writer's grants
  const helpers = text.slice(text.indexOf('-- Helper objects'));
  const statementStarts = ['CREATE', 'GRANT', 'REVOKE', 'DROP', 'ALTER'];
  expect(helpers.split('\n').filter((line) => statementStarts.some((start) => line.startsWith(start)))).toEqual([
    'CREATE OR REPLACE FUNCTION "fxt"."notes_set_updated"() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$',
    'CREATE OR REPLACE FUNCTION "fxt"."note_record_change"() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$',
    'GRANT INSERT ("topic") ON "fxt"."notes" TO "fxt_writer";',
    'GRANT UPDATE ("topic") ON "fxt"."notes" TO "fxt_writer";',
  ]);

  expect(await migrateAll()).toEqual([file]);
  const notes = await as(writer, WRITER, (tx) => tx.query(sql`SELECT id::text, body, topic FROM fxt.notes`, (row) => z.object({ id: z.string(), body: z.string(), topic: z.null() }).parse(row)));
  expect(notes.map((note) => note.body)).toEqual(['first note']);
  const [note] = notes;
  await as(writer, WRITER, (tx) => tx.execute(sql`UPDATE fxt.notes SET topic = 'travel' WHERE id = ${note?.id ?? ''}::bigint`));
  const changes = await as(auditor, WRITER, (tx) =>
    tx.query(sql`SELECT kind, after->>'topic' AS topic FROM fxt.note_changes ORDER BY id`, (row) => z.object({ kind: z.string(), topic: z.string().nullable() }).parse(row)),
  );
  expect(changes).toEqual([
    { kind: 'created', topic: null },
    { kind: 'updated', topic: 'travel' },
  ]);
});
