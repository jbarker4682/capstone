import { getTableColumns, getTableName, is, sql, type SQL } from 'drizzle-orm';
import { alias, PgTable, type PgColumn } from 'drizzle-orm/pg-core';
import {
  changesOf,
  columnRoles,
  datasetMetadata,
  isChangeTable,
  lookupRows,
  recordInfo,
  valueSchema,
  writableColumns,
  type ValueSchema,
} from 'platform-shared-iam-data/schema';
import type { ColumnMetadata } from 'runtime-agnostic-shared-data-contracts';
import * as schema from '../schema/index.ts';

/** One visible column of a dataset: its metadata and the expression reads select, filter, group, and sort by. */
export interface DatasetColumn {
  readonly key: string;
  readonly meta: ColumnMetadata;
  /** The column itself, or for a reference the joined value column (`categories.label`, a user's display name). */
  readonly expr: PgColumn;
}

export interface Join {
  readonly table: PgTable;
  readonly on: SQL;
}

/**
 * A reference's target: the referenced table's key and value columns, so a value (`Food`) resolves to its key when
 * written, and a stored key resolves to its value in history. `deletedAt` limits writes to live rows.
 */
export interface ValueReference {
  readonly table: PgTable;
  readonly key: PgColumn;
  readonly value: PgColumn;
  readonly deletedAt: PgColumn | undefined;
}

/** One column a user writes, a dimension or measure (contracts/roles.md). */
export interface WritableColumn {
  readonly key: string;
  readonly column: PgColumn;
  readonly reference: ValueReference | undefined;
}

/** What the reads need about one dataset, built once from the schema. */
export interface DatasetPlan {
  readonly name: string;
  readonly table: PgTable;
  readonly primaryKey: PgColumn;
  readonly createdAt: PgColumn;
  readonly deletedAt: PgColumn | undefined;
  readonly columns: ReadonlyMap<string, DatasetColumn>;
  readonly joins: readonly Join[];
  /** The writable columns in table order, and the schema their values are checked by. */
  readonly writable: ReadonlyMap<string, WritableColumn>;
  readonly values: ValueSchema;
  /** The dataset's change table, which the auditable views read. */
  readonly changes: ChangeTable;
  /** Resolves a stored user id to the display name, as `createdByUserId` is shown. */
  readonly actor: ValueReference;
}

export type ChangeTable = ReturnType<typeof changesOf>;

/**
 * Every record table the schema entry exports. Change tables are not record tables (contracts/schema-dsl.md "Change
 * tables"), and a lookup is shown through the references to it, so neither is a dataset.
 */
export function isRecordTable(value: unknown): value is PgTable {
  return is(value, PgTable) && !isChangeTable(value) && lookupRows(value).length === 0;
}

function keyOf(table: PgTable, column: PgColumn): string {
  const key = Object.entries(getTableColumns(table)).find(([, item]) => item === column)?.[0];
  if (key === undefined) throw new TypeError(`${getTableName(table)} has no column ${column.name}`);
  return key;
}

function columnOf(table: PgTable, key: string): PgColumn {
  const column = getTableColumns(table)[key];
  if (column === undefined) throw new TypeError(`${getTableName(table)} has no column ${key}`);
  return column;
}

function plan(table: PgTable): DatasetPlan {
  const name = getTableName(table);
  const metadata = new Map(datasetMetadata(table).map((item) => [item.key, item]));
  const columns = new Map<string, DatasetColumn>();
  const joins: Join[] = [];
  for (const { key, column, value } of columnRoles(table)) {
    const meta = metadata.get(key);
    if (meta === undefined) continue;
    if (value === undefined) {
      columns.set(key, { key, meta, expr: column });
      continue;
    }
    // One rule for every reference: join the value column's table on its primary key, each under its own alias so the
    // three user columns can each join the profiles. Left joins, since a reference such as updated_by may be null
    const target = value.table;
    const joined = alias(target, `${key}_value`);
    const targetKey = columnOf(joined, keyOf(target, recordInfo(target).primaryKey));
    joins.push({ table: joined, on: sql`${targetKey} = ${column}` });
    columns.set(key, { key, meta, expr: columnOf(joined, keyOf(target, value)) });
  }
  const info = recordInfo(table);
  return {
    name,
    table,
    primaryKey: info.primaryKey,
    createdAt: columnOf(table, 'createdAt'),
    deletedAt: deletedAtOf(table),
    columns,
    joins,
    writable: new Map(writableColumns(table).map(({ key, column, value }) => [key, { key, column, reference: valueReference(value) }])),
    values: valueSchema(table),
    changes: changesOf(table),
    actor: actorReference(table),
  };
}

// Every record table has created_by_user_id, an audit user shown by the users table's value column
function actorReference(table: PgTable): ValueReference {
  const created = columnRoles(table).find((info) => info.key === 'createdByUserId');
  const reference = valueReference(created?.value);
  if (reference === undefined) throw new TypeError(`${getTableName(table)}: createdByUserId has no value column to show`);
  return reference;
}

function deletedAtOf(table: PgTable): PgColumn | undefined {
  return recordInfo(table).softDelete ? columnOf(table, 'deletedAt') : undefined;
}

function valueReference(value: PgColumn | undefined): ValueReference | undefined {
  if (value === undefined) return undefined;
  const target = value.table;
  return { table: target, key: recordInfo(target).primaryKey, value, deletedAt: deletedAtOf(target) };
}

const plans = new Map(
  Object.values(schema)
    .flatMap((value) => (isRecordTable(value) ? [value] : []))
    .map((table) => [getTableName(table), plan(table)]),
);

/** The dataset's plan; undefined for a name that is not a dataset. */
export function datasetPlan(name: string): DatasetPlan | undefined {
  return plans.get(name);
}

export function datasetNames(): string[] {
  return [...plans.keys()];
}
