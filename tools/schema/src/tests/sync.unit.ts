import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { addSql, CANDIDATE_TEST, type ApplyRunner } from '../add-sql.ts';
import type { KitRunner } from '../drizzle-kit.ts';
import type { LookupRow } from '../load-schema.ts';
import { parseRecord } from '../record.ts';
import { sync, type Io } from '../sync.ts';

const TOOL_ROOT = fileURLToPath(new URL('../..', import.meta.url));
const BIN = join(TOOL_ROOT, 'bin/schema.js');

type Version = {
  note?: boolean;
  memo?: 'memo' | 'tag' | 'none';
  notes?: 'notes' | 'memos' | 'none';
  helpers?: 'v1' | 'v2' | 'reader-revoked' | 'duplicate';
  domain?: 'full' | 'reader-gone';
  changes?: 'exported' | 'missing';
  lookup?: readonly LookupRow[];
  amountOrder?: 'asc' | 'desc';
};

const row = (key: string, value: string): LookupRow => ({ key, value });

type Key = Record<string, string>;
const object = (key: Key, sql: string) => ({ key, sql });

/** The helper objects a version's schema module returns, as the schema helpers would: plain data. */
function helperObjects({ helpers = 'v1', note = false, memo = 'memo' }: Version): Record<string, { key: Key; sql: string }[]> {
  const expenses = { schema: 'fin', table: 'expenses' };
  const updated = object({ kind: 'function', schema: 'fin', name: 'expenses_set_updated' }, `CREATE OR REPLACE FUNCTION "fin"."expenses_set_updated"() -- ${helpers === 'v2' ? 'v2' : 'v1'}`);
  const list = [
    updated,
    object({ kind: 'trigger', ...expenses, name: 'set_updated' }, 'CREATE OR REPLACE TRIGGER set_updated BEFORE UPDATE ON "fin"."expenses";'),
    object({ kind: 'force-rls', ...expenses }, 'ALTER TABLE "fin"."expenses" FORCE ROW LEVEL SECURITY;'),
    ...(helpers === 'reader-revoked' ? [] : [object({ kind: 'table-grant', ...expenses, role: 'fin_reader', privilege: 'select' }, 'GRANT SELECT ON "fin"."expenses" TO "fin_reader";')]),
    object({ kind: 'column-grant', ...expenses, role: 'fin_reader', privilege: 'select', column: 'amount' }, 'GRANT SELECT ("amount") ON "fin"."expenses" TO "fin_reader";'),
    ...(memo === 'none' ? [] : [object({ kind: 'column-grant', ...expenses, role: 'fin_writer', privilege: 'update', column: memo }, `GRANT UPDATE ("${memo}") ON "fin"."expenses" TO "fin_writer";`)]),
    ...(note ? [object({ kind: 'column-grant', ...expenses, role: 'fin_writer', privilege: 'update', column: 'note' }, 'GRANT UPDATE ("note") ON "fin"."expenses" TO "fin_writer";')] : []),
    ...(helpers === 'duplicate' ? [updated] : []),
  ];
  const notes = (table: string) => [
    object({ kind: 'function', schema: 'fin', name: `${table}_set_identity` }, `CREATE OR REPLACE FUNCTION "fin"."${table}_set_identity"();`),
    object({ kind: 'trigger', schema: 'fin', table, name: 'set_identity' }, `CREATE OR REPLACE TRIGGER set_identity BEFORE INSERT ON "fin"."${table}";`),
    object({ kind: 'table-grant', schema: 'fin', table, role: 'fin_reader', privilege: 'select' }, `GRANT SELECT ON "fin"."${table}" TO "fin_reader";`),
  ];
  return { 'fin.expenses': list, 'fin.notes': notes('notes'), 'fin.memos': notes('memos') };
}

function domainObjects({ domain = 'full' }: Version) {
  return domain === 'reader-gone'
    ? []
    : [
        object({ kind: 'schema-usage', schema: 'fin', role: 'fin_reader' }, 'GRANT USAGE ON SCHEMA "fin" TO "fin_reader";'),
        object({ kind: 'schema-usage', schema: 'sys', role: 'fin_reader' }, 'GRANT USAGE ON SCHEMA "sys" TO "fin_reader";'),
      ];
}

// A domain schema written with plain Drizzle, as a library's src/schema/index.ts would hold it
function schemaModule(version: Version): string {
  const { note = false, memo = 'memo', notes = 'none', changes, lookup, amountOrder } = version;
  return [
    "import { getTableConfig, index, numeric, pgSchema, text, uuid } from 'drizzle-orm/pg-core';",
    "const iam = pgSchema('iam');",
    "const users = iam.table('users', { id: uuid('id').primaryKey() });",
    "export const fin = pgSchema('fin');",
    "export const categories = fin.table('categories', { id: text('id').primaryKey(), label: text('label').notNull() });",
    "export const expenses = fin.table('expenses', {",
    "  id: text('id').primaryKey(),",
    "  categoryId: text('category_id').notNull().references(() => categories.id),",
    "  ownerUserId: uuid('owner_user_id').references(() => users.id),",
    "  amount: numeric('amount', { precision: 12, scale: 2 }).notNull(),",
    ...(memo === 'none' ? [] : [`  ${memo}: text('${memo}'),`]),
    ...(note ? ["  note: text('note'),"] : []),
    ...(amountOrder === undefined ? ['});'] : [`}, (t) => [index('expenses_amount_idx').on(t.amount${amountOrder === 'desc' ? '.desc()' : ''})]);`]),
    ...(notes === 'none' ? [] : [`export const ${notes} = fin.table('${notes}', { id: text('id').primaryKey() });`]),
    // A change table the expenses table requires, as the schema helpers' requiredTables reports it
    ...(changes === undefined
      ? []
      : [
          "const expenseChanges = fin.table('expense_changes', { id: text('id').primaryKey(), expenseId: text('expense_id').notNull().references(() => expenses.id) });",
          ...(changes === 'exported' ? ['export { expenseChanges };'] : []),
          'export const requiredTables = (table) => (table === expenses ? [expenseChanges] : []);',
        ]),
    `const objects = ${JSON.stringify(helperObjects(version))};`,
    "export const helperObjects = (table) => objects[`fin.${getTableConfig(table).name}`] ?? [];",
    `export const domainHelperObjects = () => ${JSON.stringify(domainObjects(version))};`,
    // categories as a lookup, as the schema helpers' lookupRows and lookupSql report it: the seed's INSERT, else the
    // diff tools-schema passes for an upgrade, written out so the test reads what was passed
    ...(lookup === undefined
      ? []
      : [
          `const rows = ${JSON.stringify(lookup)};`,
          'export const lookupRows = (table) => (table === categories ? rows : []);',
          `const seed = ${JSON.stringify(`INSERT INTO fin.categories (id, label) VALUES ${lookup.map((item) => `('${item.key}', '${item.value}')`).join(', ')};`)};`,
          "export const lookupSql = (table, ...diff) => (table !== categories ? '' : diff.length === 0 ? seed : `-- upgrade ${JSON.stringify(diff[0])}`);",
        ]),
    '',
  ].join('\n');
}

let library: string;

async function writeSchema(version: Version): Promise<void> {
  await writeFile(join(library, 'src/schema/index.ts'), schemaModule(version));
}

// Each run is a new process, as from the target, so every run reads the schema module afresh
function runBin(...args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    execFile(process.execPath, [BIN, ...args], { cwd: library }, (error, stdout, stderr) => {
      resolve({ code: error === null ? 0 : typeof error.code === 'number' ? error.code : 1, stdout, stderr });
    });
  });
}

async function migrationFiles(): Promise<string[]> {
  return (await readdir(join(library, 'migrations'))).filter((name) => name.endsWith('.sql')).sort();
}

async function readMigration(name: string): Promise<string> {
  return readFile(join(library, 'migrations', name), 'utf8');
}

async function readRecord() {
  return parseRecord(await readFile(join(library, 'migrations/tables.json'), 'utf8'));
}

/** The diff the fixture's lookupSql was given for an upgrade, read back from the migration. */
function upgradeOf(text: string): unknown {
  const start = text.indexOf('-- upgrade ');
  if (start === -1) {return undefined;}
  const line = text.slice(start + '-- upgrade '.length);
  return JSON.parse(line.slice(0, line.indexOf('\n')));
}

/** The statements of a migration's helper block, one per line. */
async function helperLines(name: string): Promise<string[]> {
  const text = await readMigration(name);
  const start = text.indexOf('-- Helper objects');
  if (start === -1) {return [];}
  const end = text.indexOf('\n\n-- Lookup rows', start);
  return text
    .slice(start, end === -1 ? undefined : end)
    .split('\n')
    .slice(1)
    .filter((line) => line !== '');
}

beforeEach(async () => {
  library = await mkdtemp(join(tmpdir(), 'tools-schema-'));
  await mkdir(join(library, 'src/schema'), { recursive: true });
  // The fixture imports drizzle-orm, resolved through tools-schema's own dependencies
  await symlink(join(TOOL_ROOT, 'node_modules'), join(library, 'node_modules'), 'dir');
});

afterEach(async () => {
  await rm(library, { recursive: true, force: true });
});

describe('schema sync', { timeout: 120_000 }, () => {
  it('writes the first migration with every helper object, and records the file, each table, and the domain', async () => {
    await writeSchema({});
    const result = await runBin('sync');
    expect(result.code).toBe(0);
    expect(await migrationFiles()).toEqual(['0000_create_fin_categories_and_expenses_tables.sql']);
    expect(await helperLines('0000_create_fin_categories_and_expenses_tables.sql')).toEqual([
      'CREATE OR REPLACE FUNCTION "fin"."expenses_set_updated"() -- v1',
      'CREATE OR REPLACE TRIGGER set_updated BEFORE UPDATE ON "fin"."expenses";',
      'ALTER TABLE "fin"."expenses" FORCE ROW LEVEL SECURITY;',
      'GRANT SELECT ON "fin"."expenses" TO "fin_reader";',
      'GRANT SELECT ("amount") ON "fin"."expenses" TO "fin_reader";',
      'GRANT UPDATE ("memo") ON "fin"."expenses" TO "fin_writer";',
      'GRANT USAGE ON SCHEMA "fin" TO "fin_reader";',
      'GRANT USAGE ON SCHEMA "sys" TO "fin_reader";',
    ]);
    const record = await readRecord();
    expect(record.migrations.map((migration) => migration.file)).toEqual(['0000_create_fin_categories_and_expenses_tables.sql']);
    expect(record.tables.map((table) => [table.name, table.createdIn, table.helpers.length])).toEqual([
      ['fin.categories', '0000_create_fin_categories_and_expenses_tables.sql', 0],
      ['fin.expenses', '0000_create_fin_categories_and_expenses_tables.sql', 6],
    ]);
    expect(record.helpers).toHaveLength(2);
    expect(await readFile(join(library, 'erd.md'), 'utf8')).toContain('fin_expenses["fin.expenses"]');
    expect(result.stdout).toContain('migrations/0000_create_fin_categories_and_expenses_tables.sql');
  });

  it('writes nothing when the schema has not changed', async () => {
    await writeSchema({});
    await runBin('sync');
    const before = await readFile(join(library, 'migrations/tables.json'), 'utf8');
    const result = await runBin('sync');
    expect(result.code).toBe(0);
    expect(result.stdout).toContain('up to date');
    expect(await migrationFiles()).toHaveLength(1);
    expect(await readFile(join(library, 'migrations/tables.json'), 'utf8')).toBe(before);
  });

  it("adds a column with only the new column's grant, then writes nothing (T059, US5 scenario 1)", async () => {
    await writeSchema({});
    await runBin('sync');
    await writeSchema({ note: true });
    expect((await runBin('sync')).code).toBe(0);
    expect(await migrationFiles()).toEqual(['0000_create_fin_categories_and_expenses_tables.sql', '0001_add_note_column_to_fin_expenses_table.sql']);
    const text = await readMigration('0001_add_note_column_to_fin_expenses_table.sql');
    expect(text).toContain('ALTER TABLE "fin"."expenses" ADD COLUMN "note" text;');
    expect(await helperLines('0001_add_note_column_to_fin_expenses_table.sql')).toEqual(['GRANT UPDATE ("note") ON "fin"."expenses" TO "fin_writer";']);
    expect(await readFile(join(library, 'erd.md'), 'utf8')).toContain('text note');
    const record = await readFile(join(library, 'migrations/tables.json'), 'utf8');
    // The generated files now match the schema module, so a second sync has nothing to write (SC-006)
    const again = await runBin('sync');
    expect(again.stdout).toContain('up to date');
    expect(await readFile(join(library, 'migrations/tables.json'), 'utf8')).toBe(record);
  });

  it('writes a changed function alone in a numbered custom migration when no table changed', async () => {
    await writeSchema({});
    await runBin('sync');
    await writeSchema({ helpers: 'v2' });
    expect((await runBin('sync')).code).toBe(0);
    expect(await migrationFiles()).toEqual(['0000_create_fin_categories_and_expenses_tables.sql', '0001_update_fin_expenses_table_helpers.sql']);
    expect(await readMigration('0001_update_fin_expenses_table_helpers.sql')).toBe(
      '-- Helper objects, added by tools-schema (schema sync)\nCREATE OR REPLACE FUNCTION "fin"."expenses_set_updated"() -- v2\n',
    );
    const journal: unknown = JSON.parse(await readFile(join(library, 'migrations/meta/_journal.json'), 'utf8'));
    expect(journal).toMatchObject({ entries: [{ tag: '0000_create_fin_categories_and_expenses_tables' }, { tag: '0001_update_fin_expenses_table_helpers' }] });
    expect((await runBin('sync')).stdout).toContain('up to date');
  });

  it('drops a column without revoking what PostgreSQL drops with it', async () => {
    await writeSchema({});
    await runBin('sync');
    await writeSchema({ memo: 'none' });
    expect((await runBin('sync')).code).toBe(0);
    const [, file] = await migrationFiles();
    expect(file).toBe('0001_drop_memo_column_from_fin_expenses_table.sql');
    expect(await readMigration(file ?? '')).toContain('DROP COLUMN "memo"');
    expect(await helperLines(file ?? '')).toEqual([]);
  });

  it("drops a table's functions after drizzle-kit drops the table, and nothing PostgreSQL dropped with it", async () => {
    await writeSchema({ notes: 'notes' });
    await runBin('sync');
    await writeSchema({});
    expect((await runBin('sync')).code).toBe(0);
    const [, file] = await migrationFiles();
    expect(file).toBe('0001_drop_fin_notes_table.sql');
    expect(await readMigration(file ?? '')).toContain('DROP TABLE "fin"."notes"');
    expect(await helperLines(file ?? '')).toEqual(['DROP FUNCTION "fin"."notes_set_identity"();']);
  });

  it("revokes a table-wide grant and grants the role's remaining column grant again", async () => {
    await writeSchema({});
    await runBin('sync');
    await writeSchema({ helpers: 'reader-revoked' });
    expect((await runBin('sync')).code).toBe(0);
    expect(await helperLines('0001_update_fin_expenses_table_helpers.sql')).toEqual([
      'REVOKE SELECT ON "fin"."expenses" FROM "fin_reader";',
      'GRANT SELECT ("amount") ON "fin"."expenses" TO "fin_reader";',
    ]);
  });

  it("revokes usage on the domain's schema but never on sys", async () => {
    await writeSchema({});
    await runBin('sync');
    await writeSchema({ domain: 'reader-gone' });
    expect((await runBin('sync')).code).toBe(0);
    expect(await helperLines('0001_update_fin_schema_helpers.sql')).toEqual(['REVOKE USAGE ON SCHEMA "fin" FROM "fin_reader";']);
  });

  const renames: [label: string, before: Version, after: Version, message: string][] = [
    ['a table rename', { notes: 'notes' }, { notes: 'memos' }, 'fin.notes dropped and fin.memos created in one sync'],
    ['a column rename', { memo: 'memo' }, { memo: 'tag' }, 'fin.expenses: memo dropped and tag added in one sync'],
  ];
  it.each(renames)('refuses %s before drizzle-kit runs, and writes nothing', async (_label, before, after, message) => {
    await writeSchema(before);
    await runBin('sync');
    const record = await readFile(join(library, 'migrations/tables.json'), 'utf8');
    await writeSchema(after);
    const result = await runBin('sync');
    expect(result.code).toBe(1);
    expect(result.stderr).toContain(message);
    expect(result.stderr).toContain('renames are not supported');
    expect(await migrationFiles()).toHaveLength(1);
    expect(await readFile(join(library, 'migrations/tables.json'), 'utf8')).toBe(record);
  });

  it("refuses when drizzle-kit writes a change tools-schema does not record, such as an index's sort order", async () => {
    await writeSchema({ amountOrder: 'asc' });
    expect((await runBin('sync')).code).toBe(0);
    await writeSchema({ amountOrder: 'desc' });
    const result = await runBin('sync');
    expect(result.code).toBe(1);
    expect(result.stderr).toContain('tools-schema found no table change but drizzle-kit wrote 0001_');
    expect(result.stderr).toContain('restore migrations/ from git');
  });

  it('refuses two helper objects with one key and writes nothing', async () => {
    await writeSchema({ helpers: 'duplicate' });
    const result = await runBin('sync');
    expect(result.code).toBe(1);
    expect(result.stderr).toContain('more than one helper object has the key function fin expenses_set_updated');
    expect(await readdir(library)).not.toContain('migrations');
  });

  it.each([
    ['a migration file written by hand', '0001_by_hand.sql', 'SELECT 1;\n', 'is not recorded in tables.json'],
    ['an edited migration file', '0000_create_fin_categories_and_expenses_tables.sql', 'SELECT 1;\n', 'changed after it was written'],
  ])('refuses %s', async (_label, file, content, message) => {
    await writeSchema({});
    await runBin('sync');
    await writeFile(join(library, 'migrations', file), content);
    await writeSchema({ note: true });
    const result = await runBin('sync');
    expect(result.code).toBe(1);
    expect(result.stderr).toContain(`migrations/${file} ${message}`);
    expect(result.stderr).toContain('never created or edited by hand');
  });

  it('names the first migration after the record tables when their change tables are created with them', async () => {
    await writeSchema({ changes: 'exported' });
    expect((await runBin('sync')).code).toBe(0);
    expect(await migrationFiles()).toEqual(['0000_create_fin_categories_and_expenses_tables.sql']);
    expect((await readRecord()).tables.map((table) => [table.name, table.createdIn])).toContainEqual([
      'fin.expense_changes',
      '0000_create_fin_categories_and_expenses_tables.sql',
    ]);
  });

  it('fails and writes nothing when a required table is not exported', async () => {
    await writeSchema({ changes: 'missing' });
    const result = await runBin('sync');
    expect(result.code).toBe(1);
    expect(result.stderr).toContain('fin.expenses needs fin.expense_changes');
    expect(await readdir(library)).not.toContain('migrations');
  });

  it("appends a lookup's rows after the helper objects and records them", async () => {
    await writeSchema({ lookup: [row('food', 'Food')] });
    expect((await runBin('sync')).code).toBe(0);
    const [first] = await migrationFiles();
    const text = await readMigration(first ?? '');
    expect(text.indexOf('-- Lookup rows for fin.categories')).toBeGreaterThan(text.indexOf('-- Helper objects'));
    expect(text).toContain("INSERT INTO fin.categories (id, label) VALUES ('food', 'Food');");
    expect((await readRecord()).tables.map((table) => [table.name, table.lookupRows])).toEqual([
      ['fin.categories', [{ key: 'food', value: 'Food' }]],
      ['fin.expenses', undefined],
    ]);
    expect((await runBin('sync')).stdout).toContain('up to date');
  });

  it("writes an existing lookup's added, changed, and retired rows alone in a custom migration, and records the retired row", async () => {
    await writeSchema({ lookup: [row('a', 'A'), row('b', 'B'), row('c', 'C')] });
    await runBin('sync');
    // Declared in another order: rows are compared by key
    const declared = [row('d', 'D'), row('c', 'C'), row('a', 'A2')];
    await writeSchema({ lookup: declared });
    expect((await runBin('sync')).code).toBe(0);
    expect(await migrationFiles()).toEqual(['0000_create_fin_categories_and_expenses_tables.sql', '0001_update_fin_categories_table_lookup.sql']);
    const text = await readMigration('0001_update_fin_categories_table_lookup.sql');
    expect(text.startsWith('-- Lookup rows for fin.categories, added by tools-schema (schema sync)\n')).toBe(true);
    expect(upgradeOf(text)).toEqual({ added: [row('d', 'D')], updated: [row('a', 'A2')], removed: [row('b', 'B')] });
    const journal: unknown = JSON.parse(await readFile(join(library, 'migrations/meta/_journal.json'), 'utf8'));
    expect(journal).toMatchObject({ entries: [{ tag: '0000_create_fin_categories_and_expenses_tables' }, { tag: '0001_update_fin_categories_table_lookup' }] });
    const [categories] = (await readRecord()).tables;
    expect(categories).toMatchObject({ name: 'fin.categories', lookupRows: declared, retiredLookupRows: [row('b', 'B')] });
    expect((await runBin('sync')).stdout).toContain('up to date');
  });

  it("writes a lookup's upgrade after the helper objects when a table changed in the same sync", async () => {
    await writeSchema({ lookup: [row('a', 'A')] });
    await runBin('sync');
    await writeSchema({ lookup: [row('a', 'A'), row('b', 'B')], note: true });
    expect((await runBin('sync')).code).toBe(0);
    const text = await readMigration('0001_add_note_column_to_fin_expenses_table.sql');
    expect(text).toContain('ALTER TABLE "fin"."expenses" ADD COLUMN "note" text;');
    expect(text.indexOf('-- Lookup rows for fin.categories')).toBeGreaterThan(text.indexOf('-- Helper objects'));
    expect(upgradeOf(text)).toEqual({ added: [row('b', 'B')], updated: [], removed: [] });
  });

  it('refuses a retired key or value declared again, or two values swapped, and writes nothing', async () => {
    await writeSchema({ lookup: [row('a', 'A'), row('b', 'B'), row('c', 'C')] });
    await runBin('sync');
    await writeSchema({ lookup: [row('a', 'A'), row('b', 'B')] });
    await runBin('sync');
    const files = await migrationFiles();
    const record = await readFile(join(library, 'migrations/tables.json'), 'utf8');
    const refused: [readonly LookupRow[], string][] = [
      [[row('a', 'A'), row('b', 'B'), row('c', 'X')], 'key c was retired'],
      [[row('a', 'A'), row('b', 'B'), row('d', 'C')], 'value C belongs to retired key c'],
      [[row('a', 'B'), row('b', 'A')], 'keys a, b trade values in one sync'],
    ];
    for (const [lookup, problem] of refused) {
      await writeSchema({ lookup });
      const result = await runBin('sync');
      expect(result.code).toBe(1);
      expect(result.stderr).toContain(`fin.categories: ${problem}`);
      expect(await migrationFiles()).toEqual(files);
      expect(await readFile(join(library, 'migrations/tables.json'), 'utf8')).toBe(record);
    }
  });
});

function io(kit: KitRunner, apply: ApplyRunner = () => Promise.resolve({ code: 0, stderr: '' })): Io & { apply: ApplyRunner; errors: string[]; lines: string[] } {
  const errors: string[] = [];
  const lines: string[] = [];
  return { cwd: library, kit, apply, out: (line) => lines.push(line), err: (line) => errors.push(line), errors, lines };
}

describe('schema sync with a stand-in drizzle-kit', () => {
  it('fails when drizzle-kit reports an error on stderr but exits 0', async () => {
    await writeSchema({});
    const run = io(() => Promise.resolve({ code: 0, stderr: 'Error: something' }));
    expect(await sync(run)).toBe(1);
    expect(run.errors[0]).toBe('Error: something');
  });

  it('fails when drizzle-kit writes no migration for a change tools-schema found', async () => {
    await writeSchema({});
    const run = io(() => Promise.resolve({ code: 0, stderr: '' }));
    expect(await sync(run)).toBe(1);
    expect(run.errors[0]).toContain('found 2 change(s) but drizzle-kit wrote 0 file(s)');
  });
});

describe('schema add-sql', { timeout: 120_000 }, () => {
  const realKit: KitRunner = (args) =>
    new Promise((resolve) => {
      execFile(process.execPath, [join(TOOL_ROOT, 'node_modules/drizzle-kit/bin.cjs'), ...args], { cwd: library }, (error, _stdout, stderr) => {
        resolve({ code: error === null ? 0 : 1, stderr });
      });
    });
  const seed = "INSERT INTO fin.categories (id, label) VALUES ('food', 'Food');\n";

  async function prepared(): Promise<void> {
    await writeSchema({});
    await runBin('sync');
    await mkdir(join(library, 'tests/functional'), { recursive: true });
    await writeFile(join(library, CANDIDATE_TEST), '// applies the candidate\n');
    await writeFile(join(library, 'seed.sql'), seed);
  }

  it('refuses a name migrate() would reject, before running drizzle-kit', async () => {
    const kit = vi.fn<KitRunner>();
    const run = io(kit);
    expect(await addSql('Seed-Categories', 'seed.sql', run)).toBe(2);
    expect(kit).not.toHaveBeenCalled();
    expect(run.errors[0]).toContain('lowercase words');
  });

  it('writes the checked SQL as the next migration and records it, so sync accepts the file', async () => {
    await prepared();
    const candidates: string[][] = [];
    const run = io(realKit, async (folder) => {
      candidates.push((await readdir(folder)).sort());
      return { code: 0, stderr: '' };
    });
    expect(await addSql('seed_fin_categories', 'seed.sql', run)).toBe(0);
    // The throwaway apply saw every earlier migration and the candidate as the next one
    expect(candidates).toEqual([['0000_create_fin_categories_and_expenses_tables.sql', '0001_seed_fin_categories.sql']]);
    expect(await migrationFiles()).toEqual(['0000_create_fin_categories_and_expenses_tables.sql', '0001_seed_fin_categories.sql']);
    expect(await readMigration('0001_seed_fin_categories.sql')).toBe(seed);
    expect((await readRecord()).migrations.map((migration) => migration.file)).toContain('0001_seed_fin_categories.sql');
    expect((await runBin('sync')).stdout).toContain('up to date');
    await writeSchema({ note: true });
    expect((await runBin('sync')).code).toBe(0);
    expect(await migrationFiles()).toContain('0002_add_note_column_to_fin_expenses_table.sql');
  });

  it.each([
    ['SQL that does not parse', 'INSERT INTO;', 'does not parse'],
    ['SQL the generators own', 'ALTER TABLE fin.expenses ADD COLUMN topic text;', 'alters a table'],
  ])('refuses %s before applying it, and writes nothing', async (_label, sql, message) => {
    await prepared();
    await writeFile(join(library, 'seed.sql'), sql);
    const apply = vi.fn<ApplyRunner>();
    const run = io(realKit, apply);
    expect(await addSql('seed_fin_categories', 'seed.sql', run)).toBe(1);
    expect(run.errors.join('\n')).toContain(message);
    expect(apply).not.toHaveBeenCalled();
    expect(await migrationFiles()).toHaveLength(1);
  });

  it('refuses SQL that fails when applied after every earlier migration, and writes nothing', async () => {
    await prepared();
    const run = io(realKit, () => Promise.resolve({ code: 1, stderr: 'relation "fin.categories" does not exist' }));
    expect(await addSql('seed_fin_categories', 'seed.sql', run)).toBe(1);
    expect(run.errors).toEqual([
      'relation "fin.categories" does not exist',
      'schema add-sql: seed.sql failed when applied after every earlier migration; nothing was written',
    ]);
    expect(await migrationFiles()).toHaveLength(1);
  });

  it('refuses to run without the library test that applies the candidate', async () => {
    await prepared();
    await rm(join(library, CANDIDATE_TEST));
    const run = io(realKit);
    expect(await addSql('seed_fin_categories', 'seed.sql', run)).toBe(1);
    expect(run.errors[0]).toContain(`${CANDIDATE_TEST} is missing`);
  });

  it('refuses while a migration file is not recorded', async () => {
    await prepared();
    await writeFile(join(library, 'migrations/0001_by_hand.sql'), seed);
    const run = io(realKit);
    expect(await addSql('seed_fin_categories', 'seed.sql', run)).toBe(1);
    expect(run.errors[0]).toContain('0001_by_hand.sql is not recorded');
  });
});
