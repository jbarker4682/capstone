import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { is } from 'drizzle-orm';
import { getTableConfig, PgTable } from 'drizzle-orm/pg-core';
import { narrowObjects, type HelperObject } from './helper-objects.ts';
import type { LookupDiff } from './lookup-changes.ts';

/** Every domain library keeps its schema here, one file per table re-exported by this entry (contracts/schema-dsl.md). */
export const SCHEMA_ENTRY = 'src/schema/index.ts';

/** A lookup's rows as SQL: its seed `INSERT`, or, given the diff since its last migration, the upgrade (#120). */
export type LookupSql = (table: PgTable, diff?: LookupDiff) => string;

/** One declared row of a lookup table (contracts/schema-dsl.md "Lookups"). */
export type LookupRow = { readonly key: string; readonly value: string };

export type LoadedSchema = {
  /** The exported tables, sorted by qualified name. */
  readonly tables: readonly PgTable[];
  /** What the schema builder cannot express, per table, as keyed objects; none without a `helperObjects` export. */
  readonly helperObjects: (table: PgTable) => readonly HelperObject[];
  /** The objects of the whole domain, such as schema usage; none without a `domainHelperObjects` export. */
  readonly domainHelperObjects: (tables: readonly PgTable[]) => readonly HelperObject[];
  /** A lookup's rows as SQL; empty for other tables or when the module exports no `lookupSql`. */
  readonly lookupSql: LookupSql;
  /** A lookup's declared rows; none for other tables or when the module exports no `lookupRows`. */
  readonly lookupRows: (table: PgTable) => readonly LookupRow[];
  /** The tables each table needs exported with it, by qualified name, from the optional `requiredTables`. */
  readonly required: ReadonlyMap<string, readonly string[]>;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function qualifiedName(table: PgTable): string {
  const { schema, name } = getTableConfig(table);
  return schema === undefined ? name : `${schema}.${name}`;
}

/**
 * The qualified names `requiredTables(table)` returns for each exported table. A required table the module does not
 * export is refused here, so neither `schema sync` nor `migrationSql` writes a table without, say, its change table.
 */
function requiredNames(requiredTables: unknown, tables: ReadonlyMap<string, PgTable>): Map<string, readonly string[]> {
  const required = new Map<string, readonly string[]>();
  if (requiredTables === undefined) {return required;}
  if (typeof requiredTables !== 'function') {throw new TypeError('requiredTables must be a function');}
  for (const [name, table] of tables) {
    // Reflect.apply keeps the result `unknown`, so it is narrowed before use
    const result: unknown = Reflect.apply(requiredTables, undefined, [table]);
    if (!Array.isArray(result)) {throw new TypeError(`requiredTables(${name}) did not return an array`);}
    const items: readonly unknown[] = result;
    const needed = items.map((item) => {
      if (!is(item, PgTable)) {throw new TypeError(`requiredTables(${name}) returned something other than a table`);}
      return qualifiedName(item);
    });
    for (const other of needed) {
      if (!tables.has(other)) {throw new TypeError(`${name} needs ${other}, which ${SCHEMA_ENTRY} does not export`);}
    }
    required.set(name, needed);
  }
  return required;
}

/** An optional exported function of one table, called through Reflect.apply so its result stays `unknown`. */
function optionalFunction(exported: Record<string, unknown>, name: string): ((table: PgTable) => unknown) | undefined {
  const fn = exported[name];
  if (fn === undefined) {return undefined;}
  if (typeof fn !== 'function') {throw new TypeError(`${name} must be a function`);}
  return (table) => Reflect.apply(fn, undefined, [table]);
}

function lookupSqlFunction(exported: Record<string, unknown>): LookupSql {
  const fn = exported['lookupSql'];
  if (fn === undefined) {return () => '';}
  if (typeof fn !== 'function') {throw new TypeError('lookupSql must be a function');}
  return (table, diff) => {
    // Reflect.apply keeps the result `unknown`; the diff goes only to an upgrade, so a seed call stays one argument
    const result: unknown = Reflect.apply(fn, undefined, diff === undefined ? [table] : [table, diff]);
    if (typeof result !== 'string') {throw new TypeError(`lookupSql(${qualifiedName(table)}) did not return a string`);}
    return result;
  };
}

function objectsFunction(exported: Record<string, unknown>): (table: PgTable) => HelperObject[] {
  const fn = optionalFunction(exported, 'helperObjects');
  return (table) => (fn === undefined ? [] : narrowObjects(fn(table), `helperObjects(${qualifiedName(table)})`));
}

function domainObjectsFunction(exported: Record<string, unknown>): (tables: readonly PgTable[]) => HelperObject[] {
  const fn = exported['domainHelperObjects'];
  if (fn === undefined) {return () => [];}
  if (typeof fn !== 'function') {throw new TypeError('domainHelperObjects must be a function');}
  // Reflect.apply keeps the result `unknown`, so it is narrowed before use
  return (tables) => narrowObjects(Reflect.apply(fn, undefined, [tables]), 'domainHelperObjects');
}

function isLookupRow(value: unknown): value is LookupRow {
  return isRecord(value) && typeof value['key'] === 'string' && typeof value['value'] === 'string';
}

function rowsFunction(exported: Record<string, unknown>): (table: PgTable) => readonly LookupRow[] {
  const fn = optionalFunction(exported, 'lookupRows');
  return (table) => {
    if (fn === undefined) {return [];}
    const result = fn(table);
    if (!Array.isArray(result)) {throw new TypeError(`lookupRows(${qualifiedName(table)}) did not return an array`);}
    const items: readonly unknown[] = result;
    return items.map((item) => {
      if (!isLookupRow(item)) {throw new TypeError(`lookupRows(${qualifiedName(table)}) returned a row without string key and value`);}
      return { key: item.key, value: item.value };
    });
  };
}

/**
 * Reads a schema module's exports: its tables, and the optional `helperObjects`, `domainHelperObjects`, `lookupSql`,
 * `lookupRows`, and `requiredTables` the schema helpers provide (T039/T040, T069, issue #140).
 */
export function readSchemaExports(exported: unknown): LoadedSchema {
  if (!isRecord(exported)) {throw new TypeError('the schema module has no exports');}
  const tables = new Map<string, PgTable>();
  for (const value of Object.values(exported)) {
    if (is(value, PgTable)) {tables.set(qualifiedName(value), value);}
  }
  const required = requiredNames(exported['requiredTables'], tables);
  const sorted = [...tables.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, table]) => table);
  return {
    tables: sorted,
    helperObjects: objectsFunction(exported),
    domainHelperObjects: domainObjectsFunction(exported),
    lookupSql: lookupSqlFunction(exported),
    lookupRows: rowsFunction(exported),
    required,
  };
}

/**
 * Imports the library's schema entry by path at run time. There is no package import, so tools-schema has no
 * project dependency on the domain libraries that call it (critique R7-C5, R4-C17).
 */
export async function loadSchema(libraryRoot: string): Promise<LoadedSchema> {
  const exported: unknown = await import(pathToFileURL(join(libraryRoot, SCHEMA_ENTRY)).href);
  return readSchemaExports(exported);
}
