import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { compareTables, type Change } from './compare.ts';
import { describeTable } from './describe.ts';
import { generateArgs, kitFailed, listSql, MIGRATIONS_FOLDER, type KitRunner } from './drizzle-kit.ts';
import { renderErd } from './erd.ts';
import { diffHelpers, duplicateKeys, hasChanges, helperStatements, type Dropped, type HelperChanges } from './helper-changes.ts';
import { loadSchema, qualifiedName } from './load-schema.ts';
import { diffLookupRows } from './lookup-changes.ts';
import { currentObjects, helperBlock, lookupBlock } from './migration-sql.ts';
import { helperMigrationName, lookupMigrationName, migrationName } from './name.ts';
import { formatRecord, readRecord, RECORD_FILE, sha256, type DomainRecord, type RecordedMigration, type RecordedTable } from './record.ts';

export const ERD_FILE = 'erd.md';

export type Io = {
  readonly cwd: string;
  readonly kit: KitRunner;
  readonly out: (line: string) => void;
  readonly err: (line: string) => void;
};

async function readText(path: string): Promise<string | undefined> {
  try {
    return await readFile(path, 'utf8');
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {return undefined;}
    throw error;
  }
}

/** Writes the file only when its content differs, so "files written" lists real changes. */
async function writeIfChanged(path: string, content: string): Promise<boolean> {
  if ((await readText(path)) === content) {return false;}
  await writeFile(path, content);
  return true;
}

/**
 * Every `.sql` file must be one tables.json records, with the content it recorded, and every recorded file must
 * still be there: migration files are written only by schema sync and schema add-sql (issue #140).
 */
export async function migrationFileProblems(folder: string, recorded: readonly RecordedMigration[]): Promise<string[]> {
  const files = await listSql(folder);
  const byFile = new Map(recorded.map((migration) => [migration.file, migration.sha256]));
  const problems: string[] = [];
  for (const file of files) {
    const expected = byFile.get(file);
    if (expected === undefined) {problems.push(`${MIGRATIONS_FOLDER}/${file} is not recorded in ${RECORD_FILE}`);}
    else if (sha256(await readFile(join(folder, file), 'utf8')) !== expected) {
      problems.push(`${MIGRATIONS_FOLDER}/${file} changed after it was written`);
    }
  }
  for (const { file } of recorded) {
    if (!files.includes(file)) {problems.push(`${MIGRATIONS_FOLDER}/${file} is recorded in ${RECORD_FILE} but missing`);}
  }
  return problems;
}

/**
 * The changes drizzle-kit would ask about, whether something was renamed: a table dropped and another created in one
 * schema, or a column dropped and another added in one table. Refused before drizzle-kit runs, so it never needs a
 * terminal, and so no rename reaches the helper objects' keys, which a rename would break (issue #140).
 */
function renameShapes(changes: readonly Change[]): string[] {
  const schemaOf = (table: string) => table.slice(0, table.indexOf('.'));
  const created = changes.filter((change) => change.kind === 'create-table').map((change) => change.table);
  const dropped = changes.filter((change) => change.kind === 'drop-table').map((change) => change.table);
  const problems = [...new Set(dropped.map(schemaOf))]
    .filter((schema) => created.some((table) => schemaOf(table) === schema))
    .map(
      (schema) =>
        `${schema}: ${dropped.filter((table) => schemaOf(table) === schema).join(', ')} dropped and ` +
        `${created.filter((table) => schemaOf(table) === schema).join(', ')} created in one sync`,
    );
  for (const change of changes) {
    if (change.kind !== 'add-columns') {continue;}
    const drop = changes.find((other) => other.kind === 'drop-columns' && other.table === change.table);
    if (drop !== undefined && drop.kind === 'drop-columns') {
      problems.push(`${change.table}: ${drop.columns.join(', ')} dropped and ${change.columns.join(', ')} added in one sync`);
    }
  }
  return problems;
}

function droppedBy(changes: readonly Change[]): Dropped {
  const columns = new Map<string, Set<string>>();
  for (const change of changes) {
    if (change.kind === 'drop-columns') {columns.set(change.table, new Set(change.columns));}
  }
  return { tables: new Set(changes.filter((change) => change.kind === 'drop-table').map((change) => change.table)), columns };
}

/** The tables, else the domain's own schemas, whose objects changed, which a helper-only migration is named after. */
function helperName(changes: HelperChanges, ownSchemas: ReadonlySet<string>): string {
  const all = [...changes.added, ...changes.changed, ...changes.removed];
  const owners = all.flatMap(({ owner }) => (owner === undefined ? [] : [owner]));
  const schemas = all.map(({ key }) => key.schema).filter((schema) => ownSchemas.has(schema));
  return helperMigrationName(owners, schemas.length > 0 ? schemas : all.map(({ key }) => key.schema));
}

/**
 * Brings the library's generated files up to date with its schema (contracts/schema-dsl.md): the next migration,
 * named after what changed, with drizzle-kit's statements and the helper objects added, changed, or removed;
 * `migrations/tables.json`; and `erd.md`.
 */
export async function sync(io: Io): Promise<number> {
  const migrations = join(io.cwd, MIGRATIONS_FOLDER);
  const schema = await loadSchema(io.cwd);
  const recorded = await readRecord(migrations);

  const fileProblems = await migrationFileProblems(migrations, recorded.migrations);
  if (fileProblems.length > 0) {
    for (const problem of fileProblems) {io.err(`schema sync: ${problem}`);}
    io.err('schema sync: migration files are written by schema sync and schema add-sql only, never created or edited by hand');
    return 1;
  }

  const current = schema.tables.map((table) => ({
    table,
    description: describeTable(table),
    lookupSql: schema.lookupSql(table),
    lookupRows: schema.lookupRows(table),
  }));
  const objects = currentObjects(schema);
  const duplicates = duplicateKeys(objects);
  if (duplicates.length > 0) {
    for (const key of duplicates) {io.err(`schema sync: more than one helper object has the key ${key}`);}
    io.err('schema sync: helper object keys must be unique; this is a bug in the schema helpers, nothing was written');
    return 1;
  }

  // Committed migrations never change, so an existing lookup's rows change through a generated upgrade (issue #120)
  const recordedByName = new Map(recorded.tables.map((table) => [table.name, table]));
  const lookupChanges = current.flatMap((entry) => {
    const before = recordedByName.get(entry.description.name);
    if (before === undefined || entry.lookupRows.length === 0) {return [];}
    return [{ entry, changes: diffLookupRows(entry.description.name, before.lookupRows ?? [], before.retiredLookupRows ?? [], entry.lookupRows) }];
  });
  const lookupProblems = lookupChanges.flatMap(({ changes }) => changes.problems);
  if (lookupProblems.length > 0) {
    for (const problem of lookupProblems) {io.err(`schema sync: ${problem};`);}
    io.err('schema sync: a retired lookup row keeps its key and value, and two values swap only across two syncs; nothing was written');
    return 1;
  }
  const changedLookups = lookupChanges.filter(({ changes }) => changes.hasChanges);

  const changes = compareTables(
    recorded.tables,
    current.map((entry) => entry.description),
  );
  const renames = renameShapes(changes);
  if (renames.length > 0) {
    for (const problem of renames) {io.err(`schema sync: ${problem};`);}
    io.err('schema sync: renames are not supported, and drizzle-kit would ask whether one was meant; drop in one sync and add in the next');
    return 1;
  }

  const helperChanges = diffHelpers(
    [...recorded.tables.map((table) => ({ owner: table.name, helpers: table.helpers })), { owner: undefined, helpers: recorded.helpers }],
    objects,
  );
  const createdNow = new Set(changes.filter((change) => change.kind === 'create-table').map((change) => change.table));
  // A table created with the table that requires it (a record table's change table) is part of creating that one,
  // so the name lists only the tables a domain defines itself
  const createdWith = new Set([...createdNow].flatMap((table) => schema.required.get(table) ?? []));
  const named = changes.filter((change) => !(change.kind === 'create-table' && createdWith.has(change.table)));
  const ownSchemas = new Set(
    [...recorded.tables.map((table) => table.name), ...current.map((entry) => entry.description.name)].map((table) => table.slice(0, table.indexOf('.'))),
  );
  const helpersChanged = hasChanges(helperChanges);
  // drizzle-kit writes no file when only helper objects or lookups' rows changed; --custom gets one numbered after the last
  const customOnly = changes.length === 0 && (helpersChanged || changedLookups.length > 0);
  const lookupName = () => lookupMigrationName(changedLookups.map(({ entry }) => entry.description.name));
  const name =
    changes.length > 0 ? migrationName(named) : helpersChanged ? helperName(helperChanges, ownSchemas) : customOnly ? lookupName() : undefined;

  // drizzle-kit compares its own snapshots, which hold what tables.json does not (an index's operator class or sort
  // order), so it runs even when tools-schema finds no table change, and must then write nothing (ADR 0046)
  if (changes.length === 0) {
    const before = new Set(await listSql(migrations));
    const result = await io.kit(generateArgs([]), io.cwd);
    if (kitFailed(result)) {
      io.err(result.stderr.trim() === '' ? `schema sync: drizzle-kit exited with ${result.code}` : result.stderr.trim());
      return 1;
    }
    const added = (await listSql(migrations)).filter((file) => !before.has(file));
    if (added.length > 0) {
      io.err(`schema sync: tools-schema found no table change but drizzle-kit wrote ${added.join(', ')}:`);
      io.err("schema sync: a change tools-schema does not record (such as an index's operator class or sort order) is not generated yet; restore migrations/ from git");
      return 1;
    }
  }

  const written: string[] = [];
  let migration: RecordedMigration | undefined;
  if (name !== undefined) {
    const before = new Set(await listSql(migrations));
    const result = await io.kit(generateArgs([...(customOnly ? ['--custom'] : []), '--name', name]), io.cwd);
    if (kitFailed(result)) {
      io.err(result.stderr.trim() === '' ? `schema sync: drizzle-kit exited with ${result.code}` : result.stderr.trim());
      return 1;
    }
    const added = (await listSql(migrations)).filter((file) => !before.has(file));
    const [file] = added;
    if (added.length !== 1 || file === undefined || !file.endsWith(`_${name}.sql`)) {
      io.err(
        `schema sync: tools-schema found ${changes.length} change(s) but drizzle-kit wrote ${added.length} file(s): ` +
          (added.join(', ') || 'none'),
      );
      return 1;
    }
    const path = join(migrations, file);
    // A custom migration holds only drizzle-kit's comment line, which the helper objects and lookup rows replace
    const kitSql = customOnly ? '' : await readFile(path, 'utf8');
    const statements = helperStatements(helperChanges, objects, droppedBy(changes), ownSchemas);
    // After the helper objects, so the triggers that fill the rows' identity and record their changes exist
    const created = current
      .filter((entry) => createdNow.has(entry.description.name) && entry.lookupSql.trim() !== '')
      .map((entry) => lookupBlock(entry.description.name, entry.lookupSql));
    const upgraded = changedLookups.map(({ entry, changes: { diff } }) => lookupBlock(entry.description.name, schema.lookupSql(entry.table, diff)));
    const content = `${kitSql}${statements.length === 0 ? '' : helperBlock(statements)}${[...created, ...upgraded].join('')}`;
    const final = customOnly ? content.trimStart() : content;
    await writeFile(path, final);
    migration = { file, sha256: sha256(final) };
    written.push(`${MIGRATIONS_FOLDER}/${file}`, `${MIGRATIONS_FOLDER}/meta/`);
  }

  await mkdir(migrations, { recursive: true });
  const createdIn = new Map(recorded.tables.map((table) => [table.name, table.createdIn]));
  const fingerprints = (owner: string | undefined) =>
    objects.filter((object) => object.owner === owner).map((object) => ({ key: object.key, sha256: sha256(object.sql) }));
  const retired = new Map(lookupChanges.map(({ entry, changes: { nextRetired } }) => [entry.description.name, nextRetired]));
  const tables: RecordedTable[] = current.map((entry) => {
    const retiredRows = retired.get(entry.description.name) ?? [];
    return {
      ...entry.description,
      createdIn: createdIn.get(entry.description.name) ?? migration?.file ?? '',
      helpers: fingerprints(entry.description.name),
      // Only lookups carry rows, and only one that retired some keeps them, so the records of others stay as they were
      ...(entry.lookupRows.length === 0 ? {} : { lookupRows: entry.lookupRows }),
      ...(retiredRows.length === 0 ? {} : { retiredLookupRows: retiredRows }),
    };
  });
  const record: DomainRecord = {
    migrations: [...recorded.migrations, ...(migration === undefined ? [] : [migration])],
    helpers: fingerprints(undefined),
    tables,
  };
  if (await writeIfChanged(join(migrations, RECORD_FILE), formatRecord(record))) {
    written.push(`${MIGRATIONS_FOLDER}/${RECORD_FILE}`);
  }
  if (await writeIfChanged(join(io.cwd, ERD_FILE), renderErd(schema.tables))) {written.push(ERD_FILE);}

  const names = schema.tables.map((table) => qualifiedName(table)).join(', ');
  io.out(written.length === 0 ? `schema sync: up to date (${names})` : `schema sync: wrote ${written.join(', ')}`);
  return 0;
}
