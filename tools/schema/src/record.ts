import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Json, TableDescription } from './describe.ts';
import { narrowKey, type HelperKey } from './helper-objects.ts';
import type { LookupRow } from './load-schema.ts';

/** tools-schema's record of the domain as of the last migration, beside drizzle-kit's `meta/`. */
export const RECORD_FILE = 'tables.json';

/** A recorded helper object: its key and the sha256 of the SQL that created it (issue #140). */
export type RecordedHelper = { readonly key: HelperKey; readonly sha256: string };

/** A migration file and the sha256 of its content, so a file added or edited by hand is refused (issue #140). */
export type RecordedMigration = { readonly file: string; readonly sha256: string };

export type RecordedTable = TableDescription & {
  /** The migration that created the table. */
  readonly createdIn: string;
  /** The table's helper objects as the last migration left them. */
  readonly helpers: readonly RecordedHelper[];
  /** A lookup's declared rows as its migrations left them; absent for other tables. */
  readonly lookupRows?: readonly LookupRow[];
  /** A lookup's rows its migrations retired by a soft delete, whose keys and values stay taken; absent when none (#120). */
  readonly retiredLookupRows?: readonly LookupRow[];
};

export type DomainRecord = {
  readonly migrations: readonly RecordedMigration[];
  /** The domain's own helper objects, such as schema usage, which belong to no one table. */
  readonly helpers: readonly RecordedHelper[];
  readonly tables: readonly RecordedTable[];
};

export const EMPTY_RECORD: DomainRecord = { migrations: [], helpers: [], tables: [] };

function isLookupRow(value: unknown): value is LookupRow {
  return isObject(value) && typeof value['key'] === 'string' && typeof value['value'] === 'string';
}

export function sha256(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

function isJson(value: unknown): value is Json {
  if (value === null || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {return true;}
  if (Array.isArray(value)) {return value.every((item) => isJson(item));}
  if (typeof value !== 'object') {return false;}
  return Object.values(value).every((item) => isJson(item));
}

function isObject(value: unknown): value is { [key: string]: unknown } {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function list(value: unknown, where: string): readonly unknown[] {
  if (!Array.isArray(value)) {throw new TypeError(`${where} is not a list`);}
  return value;
}

function narrowHelpers(value: unknown, where: string): RecordedHelper[] {
  return list(value, where).map((item, index) => {
    const at = `${where}[${index}]`;
    if (!isObject(item) || typeof item['sha256'] !== 'string') {throw new TypeError(`${at} needs a key and sha256`);}
    return { key: narrowKey(item['key'], at), sha256: item['sha256'] };
  });
}

function narrowRows(value: unknown, where: string, field: string): LookupRow[] {
  return list(value, `${where}.${field}`).map((row) => {
    if (!isLookupRow(row)) {throw new TypeError(`${where} has a lookup row without string key and value`);}
    return { key: row.key, value: row.value };
  });
}

function narrowTable(value: unknown, index: number): RecordedTable {
  const where = `${RECORD_FILE}: tables[${index}]`;
  if (!isObject(value)) {throw new TypeError(`${where} is not an object`);}
  const { name, columns, other, createdIn, helpers, lookupRows, retiredLookupRows } = value;
  if (typeof name !== 'string' || typeof createdIn !== 'string') {throw new TypeError(`${where} needs string name and createdIn`);}
  if (!Array.isArray(columns) || !isJson(other)) {throw new TypeError(`${where} needs columns and other`);}
  const narrowed = columns.map((column: unknown) => {
    if (!isObject(column) || typeof column['name'] !== 'string' || !isJson(column['definition'])) {
      throw new TypeError(`${where} has a column without name and definition`);
    }
    return { name: column['name'], definition: column['definition'] };
  });
  return {
    name,
    columns: narrowed,
    other,
    createdIn,
    helpers: narrowHelpers(helpers, `${where}.helpers`),
    ...(lookupRows === undefined ? {} : { lookupRows: narrowRows(lookupRows, where, 'lookupRows') }),
    ...(retiredLookupRows === undefined ? {} : { retiredLookupRows: narrowRows(retiredLookupRows, where, 'retiredLookupRows') }),
  };
}

function narrowMigrations(value: unknown): RecordedMigration[] {
  return list(value, `${RECORD_FILE}: migrations`).map((item, index) => {
    if (!isObject(item) || typeof item['file'] !== 'string' || typeof item['sha256'] !== 'string') {
      throw new TypeError(`${RECORD_FILE}: migrations[${index}] needs string file and sha256`);
    }
    return { file: item['file'], sha256: item['sha256'] };
  });
}

/** Parses the record's text; checked here because the file is read back from disk. */
export function parseRecord(text: string): DomainRecord {
  const parsed: unknown = JSON.parse(text);
  if (!isObject(parsed)) {throw new TypeError(`${RECORD_FILE} is not an object`);}
  return {
    migrations: narrowMigrations(parsed['migrations']),
    helpers: narrowHelpers(parsed['helpers'], `${RECORD_FILE}: helpers`),
    tables: list(parsed['tables'], `${RECORD_FILE}: tables`).map((table, index) => narrowTable(table, index)),
  };
}

export function formatRecord(record: DomainRecord): string {
  const migrations = [...record.migrations].sort((a, b) => a.file.localeCompare(b.file));
  const tables = [...record.tables].sort((a, b) => a.name.localeCompare(b.name));
  return `${JSON.stringify({ migrations, helpers: record.helpers, tables }, null, 2)}\n`;
}

/** The record in a migrations folder; empty before the domain's first migration. */
export async function readRecord(migrationsFolder: string): Promise<DomainRecord> {
  try {
    return parseRecord(await readFile(join(migrationsFolder, RECORD_FILE), 'utf8'));
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {return EMPTY_RECORD;}
    throw error;
  }
}
