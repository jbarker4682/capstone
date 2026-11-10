import type { PgColumn, PgTable } from 'drizzle-orm/pg-core';
import type { ColumnOptions } from './column.ts';
import type { Domain } from './domain.ts';
import type { Grants } from './grants.ts';

// The helpers' records of the tables table() built, in a module of their own so that what reads them (column roles,
// the matcher) can be used while table() builds a table's indexes without an import cycle (issue #140)

/** `user-data` rows have a row owner and row-level security; `lookup` and `system` rows do not. */
export type TableKind = 'user-data' | 'lookup' | 'system';

/** One declared row of a lookup: its key and the value references show. */
export interface LookupRow {
  readonly key: string;
  readonly value: string;
}

/** What the helpers know about a table beyond Drizzle's definition, for `helperObjects` and `datasetMetadata`. */
export interface TableRecord {
  readonly domain: Domain;
  readonly name: string;
  readonly kind: TableKind;
  readonly softDelete: boolean;
  readonly grants: Grants;
  /** The single primary-key column's key, which change rows reference. */
  readonly primaryKey: string;
  /** The domain's own columns by key, without the ones the helpers add. */
  readonly columns: Readonly<Record<string, ColumnOptions>>;
  /** The column a reference to this table shows; none for a table no reference shows. */
  readonly valueColumn: (() => PgColumn) | undefined;
  /** A lookup's declared rows, in declared order. */
  readonly lookupRows: readonly LookupRow[] | undefined;
}

const records = new WeakMap<PgTable, TableRecord>();

export function setRecord(table: PgTable, record: TableRecord): void {
  records.set(table, record);
}

export function tableRecord(table: PgTable): TableRecord {
  const record = records.get(table);
  if (record === undefined) throw new TypeError('the table was not defined with the schema helpers table()');
  return record;
}

/** The record of a table defined with the helpers; undefined for any other table. */
export function findRecord(table: PgTable): TableRecord | undefined {
  return records.get(table);
}
