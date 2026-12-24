import { getTableColumns } from 'drizzle-orm';
import { getTableConfig, type PgColumn, type PgTable } from 'drizzle-orm/pg-core';
import type { ColumnRole, ColumnType } from 'runtime-agnostic-shared-data-contracts';
import { findRecord, tableRecord } from './records.ts';

/** One column of a record table with its deduced role (data-model.md "Column roles"). */
export interface ColumnInfo {
  readonly key: string;
  readonly column: PgColumn;
  readonly role: ColumnRole;
  /** For a reference, the referenced table's value column, which the column is shown, filtered, and sorted by. */
  readonly value: PgColumn | undefined;
}

const AUDIT_TIMES = new Set(['created_at', 'updated_at']);

// The soft-delete columns are null in every row a read can return (every read adds deleted_at IS NULL from the raw
// column, not from metadata), so publishing them only invited a filter that matches nothing (#326)
const SOFT_DELETE_PREFIX = 'deleted_';

/** A column's value type for metadata; undefined for a type metadata has none for (jsonb, boolean). */
export function columnType(column: PgColumn): ColumnType | undefined {
  const type = column.getSQLType();
  if (type === 'text' || type === 'uuid' || type.startsWith('varchar')) {return 'text';}
  if (type === 'date') {return 'date';}
  if (type.startsWith('timestamp')) {return 'timestamp';}
  if (type.startsWith('numeric')) {return 'decimal';}
  if (type === 'smallint' || type === 'integer' || type === 'bigint') {return 'integer';}
  return undefined;
}

/** The table each single-column foreign key references, by column name. */
function referencedTables(table: PgTable): Map<string, PgTable> {
  const targets = new Map<string, PgTable>();
  for (const key of getTableConfig(table).foreignKeys) {
    const reference = key.reference();
    const [column, ...rest] = reference.columns;
    if (column !== undefined && rest.length === 0) {targets.set(column.name, reference.foreignTable);}
  }
  return targets;
}

/** The columns the helpers add are named by fixed rules: identity, update, soft delete, and row owner. */
function helperRole(name: string): ColumnRole {
  if (name === 'owner_user_id') {return 'key';}
  if (name.startsWith(SOFT_DELETE_PREFIX)) {return 'internal';}
  if (AUDIT_TIMES.has(name)) {return 'audit_time';}
  if (name.endsWith('_by_user_id')) {return 'audit_user';}
  return 'internal';
}

function domainRole(column: PgColumn, override: ColumnRole | undefined, target: PgTable | undefined): ColumnRole {
  if (override !== undefined) {return override;}
  if (column.primary) {return 'key';}
  // A foreign key is a reference when its table declares the value to show; otherwise it is only a key
  if (target !== undefined) {return findRecord(target)?.valueColumn === undefined ? 'key' : 'dimension';}
  const type = columnType(column);
  return type === 'decimal' || type === 'integer' ? 'measure' : 'dimension';
}

/** Every column of a record table with its role, in table order: the domain's columns, then the helpers'. */
export function columnRoles(table: PgTable): ColumnInfo[] {
  const record = tableRecord(table);
  const targets = referencedTables(table);
  return Object.entries(getTableColumns(table)).map(([key, column]) => {
    const own = record.columns[key];
    const target = targets.get(column.name);
    const role = own === undefined ? helperRole(column.name) : domainRole(column, own.meta?.role, target);
    const valueColumn = target === undefined ? undefined : findRecord(target)?.valueColumn;
    const shown = role === 'dimension' || role === 'audit_user';
    return { key, column, role, value: shown && valueColumn !== undefined ? valueColumn() : undefined };
  });
}

/** The columns a user writes: dimensions and measures, never keys, identity, or internal columns (contracts/roles.md). */
export function writableColumns(table: PgTable): ColumnInfo[] {
  return columnRoles(table).filter((info) => info.role === 'dimension' || info.role === 'measure');
}
