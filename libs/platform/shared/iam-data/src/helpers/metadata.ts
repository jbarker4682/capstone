import { getTableColumns, is } from 'drizzle-orm';
import { PgNumeric, type PgColumn, type PgTable } from 'drizzle-orm/pg-core';
import {
  datePart,
  type ActionMetadata,
  type ColumnMetadata,
  type ColumnType,
  type DatasetMetadata,
  type FieldConstraints,
  type FieldMetadata,
  type FilterOperator,
} from 'runtime-agnostic-shared-data-contracts';
import type { ColumnOptions, ValueBound } from './column.ts';
import { hasChangeTable } from './history.ts';
import { actionsOf } from './records.ts';
import { columnRoles, columnType, writableColumns, type ColumnInfo } from './roles.ts';
import { numericPattern } from './rules.ts';
import { findRecord, tableRecord } from './table.ts';

/**
 * Operators follow from the type (data-model.md "Column roles"); `like` is added only where the entered column is
 * searchable, the columns the matcher indexes and grants for (ADR 0099).
 */
const OPERATORS: Readonly<Record<ColumnType, readonly FilterOperator[]>> = {
  text: ['eq', 'in', 'contains'],
  date: ['eq', 'range'],
  timestamp: ['eq', 'range'],
  decimal: ['eq', 'in', 'range'],
  integer: ['eq', 'in', 'range'],
};

/** A type's operators, with `like` where the column entered is searchable (ADR 0099). */
function filtersOf(type: ColumnType, entered: ColumnOptions): FilterOperator[] {
  return entered.searchable === true ? [...OPERATORS[type], 'like'] : [...OPERATORS[type]];
}

/** The options `column()` gave a column, found through its table; none for a column the helpers added. */
function optionsOfColumn(column: PgColumn): ColumnOptions {
  const key = Object.entries(getTableColumns(column.table)).find(([, item]) => item === column)?.[0];
  return key === undefined ? {} : (findRecord(column.table)?.columns[key] ?? {});
}

/** `required` is the column's own; the rest come from the column whose value is entered, a reference's value column. */
function constraints(column: PgColumn, shown: PgColumn, options: ColumnOptions): FieldConstraints {
  const rules = options.rules;
  const derived =
    is(shown, PgNumeric) && shown.precision !== undefined ? numericPattern(shown.precision, shown.scale ?? 0, rules) : null;
  const bound = (value: ValueBound | undefined) => (value === undefined ? null : { value: value.value, exclusive: value.exclusive });
  return {
    required: column.notNull,
    minLength: rules?.minLength ?? null,
    maxLength: rules?.maxLength ?? null,
    trim: rules?.trim === true,
    minValue: bound(rules?.minValue),
    maxValue: bound(rules?.maxValue),
    pattern: rules?.pattern ?? derived,
  };
}

/** A lookup's declared values for a reference to it, else the column's inline value list; null for an open set. */
function valueSet(value: PgColumn | undefined, options: ColumnOptions): string[] | null {
  const rows = value === undefined ? undefined : findRecord(value.table)?.lookupRows;
  if (rows !== undefined) {return rows.map((row) => row.value);}
  return options.rules?.oneOf === undefined ? null : [...options.rules.oneOf];
}

/**
 * One column as a form field checks it: the type, value set, and constraints of the value entered, which for a
 * reference is its value column's; undefined for a type metadata has no name for (jsonb, boolean). The same
 * derivation serves the published metadata and the server's value schemas, so both check one set of rules.
 */
export function fieldOf({ column, value }: ColumnInfo): FieldMetadata | undefined {
  const shown = value ?? column;
  const type = columnType(shown);
  if (type === undefined) {return undefined;}
  const entered = value === undefined ? optionsOfColumn(column) : optionsOfColumn(value);
  return { type, values: valueSet(value, entered), constraints: constraints(column, shown, entered) };
}

function columnsOf(table: PgTable): ColumnMetadata[] {
  const record = tableRecord(table);
  return columnRoles(table).flatMap((info) => {
    const { key, column, role, value } = info;
    if (role === 'key' || role === 'internal') {return [];}
    const field = fieldOf(info);
    if (field === undefined) {
      throw new TypeError(`${record.domain.name}.${record.name}: column ${key} is ${(value ?? column).getSQLType()}, which has no metadata type`);
    }
    // Set when the helpers defined the table, so a visible column without one is a helper column the helpers left out
    const messageKey = record.messageKeys[key];
    if (messageKey === undefined) {throw new TypeError(`${record.domain.name}.${record.name}: column ${key} has no message key`);}
    const own = optionsOfColumn(column);
    const entered = value === undefined ? own : optionsOfColumn(value);
    const { type } = field;
    const item: ColumnMetadata = {
      key,
      messageKey,
      role,
      type,
      filters: filtersOf(type, entered),
      sortable: true,
      group: role !== 'dimension' ? false : type === 'date' || type === 'timestamp' ? [...datePart.options] : true,
      aggregates: role === 'measure' ? ['sum', 'avg', 'min', 'max'] : [],
      values: field.values,
      measure: own.meta?.measure ?? null,
      pii: entered.meta?.pii ?? null,
      constraints: field.constraints,
    };
    return [item];
  });
}

/** The published actions: `create` only, each filling every writable column, with its rules (ADR 0069, ADR 0070). */
function actionsMetadata(table: PgTable): ActionMetadata[] {
  const created = actionsOf(table).filter((entry) => entry.kind === 'create');
  if (created.length === 0) {return [];}
  const fieldKeys = writableColumns(table).map((info) => info.key);
  return created.map((entry) => ({ name: entry.name, kind: 'create', fieldKeys, rules: [...entry.rules] }));
}

/**
 * The dataset as plain data (contracts/schema-dsl.md "Metadata"): its visible columns in table order, each with the
 * label message key `table()` gave it, keys and internal columns left out, a reference listed under its own key with
 * its value column's type, value set, and rules; its published actions; and whether its rows keep a history.
 * Everything is deduced from the schema, the column's rules (the same as its CHECK constraint), the table's action
 * declarations, and its change table.
 */
export function datasetMetadata(table: PgTable): DatasetMetadata {
  return { columns: columnsOf(table), actions: actionsMetadata(table), history: hasChangeTable(table) };
}
