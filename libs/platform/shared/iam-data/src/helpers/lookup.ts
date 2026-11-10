import type { PgTable } from 'drizzle-orm/pg-core';
import type { Domain } from './domain.ts';
import type { Grants } from './grants.ts';
import { literal } from './rules.ts';
import { defineLookup, findRecord, recordInfo, type Builders, type LookupRow } from './table.ts';

export interface LookupOptions<TColumns extends Builders> {
  /** The key column (the primary key) and the value column, by key, as in `table()`. */
  readonly columns: TColumns;
  /** The column references to this lookup show; unique. */
  readonly value: Extract<keyof TColumns, string>;
  /** Every row, generated into the domain's seed migration (FR-060). */
  readonly values: readonly LookupRow[];
  readonly grants: Grants;
}

function checkRows(domain: Domain, name: string, rows: readonly LookupRow[]): void {
  if (rows.length === 0) throw new TypeError(`${domain.name}.${name}: a lookup needs at least one value`);
  const fields: readonly (keyof LookupRow)[] = ['key', 'value'];
  for (const field of fields) {
    const seen = new Set<string>();
    for (const row of rows) {
      if (row[field] === '') throw new TypeError(`${domain.name}.${name}: a lookup ${field} cannot be empty`);
      if (seen.has(row[field])) throw new TypeError(`${domain.name}.${name}: lookup ${field} ${row[field]} is declared twice`);
      seen.add(row[field]);
    }
  }
}

/**
 * A lookup (contracts/schema-dsl.md): shared rows declared in code, with soft delete, a unique value column, and a
 * change table like any record table; references to it show, filter, and sort by its value.
 */
export function lookup<TName extends string, TColumns extends Builders>(domain: Domain, name: TName, options: LookupOptions<TColumns>) {
  checkRows(domain, name, options.values);
  return defineLookup(domain, name, options);
}

/**
 * A lookup's declared rows, for tools-schema's record; none for any other table. tools-schema asks about every
 * exported table, change tables included, so a table not defined with `table()` has none rather than throwing.
 */
export function lookupRows(table: PgTable): readonly LookupRow[] {
  return findRecord(table)?.lookupRows ?? [];
}

/**
 * The declared rows of a lookup as one INSERT, which schema sync appends to the migration that creates the lookup;
 * the migration job's request context fills their identity. Empty for any other table, as `helperObjects` is when it has
 * nothing to add. Values are schema code, never caller input; they are still quoted.
 */
export function lookupSql(table: PgTable): string {
  const record = findRecord(table);
  if (record?.lookupRows === undefined || record.valueColumn === undefined) return '';
  const key = recordInfo(table).primaryKey.name;
  const value = record.valueColumn().name;
  const rows = record.lookupRows.map((row) => `(${literal(row.key)}, ${literal(row.value)})`).join(', ');
  return `INSERT INTO "${record.domain.name}"."${record.name}" ("${key}", "${value}") VALUES ${rows};\n`;
}
