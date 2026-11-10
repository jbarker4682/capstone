import { getTableColumns, is } from 'drizzle-orm';
import { PgNumeric, type PgColumn, type PgTable } from 'drizzle-orm/pg-core';
import type { ColumnMetadata, ColumnType, FieldConstraints, FilterOperator } from 'runtime-agnostic-shared-data-contracts';
import type { ColumnOptions, ValueBound } from './column.ts';
import { columnRoles, columnType } from './roles.ts';
import { numericPattern } from './rules.ts';
import { findRecord, tableRecord } from './table.ts';

/** Operators follow from the type (data-model.md "Column roles"). */
const OPERATORS: Readonly<Record<ColumnType, readonly FilterOperator[]>> = {
  text: ['eq', 'in', 'contains', 'like'],
  date: ['eq', 'range'],
  timestamp: ['eq', 'range'],
  decimal: ['eq', 'in', 'range'],
  integer: ['eq', 'in', 'range'],
};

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
  if (rows !== undefined) return rows.map((row) => row.value);
  return options.rules?.oneOf === undefined ? null : [...options.rules.oneOf];
}

/**
 * The dataset's visible columns as plain data, in table order (contracts/schema-dsl.md "Metadata"): keys and
 * internal columns are left out, and a reference is listed under its own key with its value column's type, value set,
 * and rules. Everything is deduced from the schema and the column's rules, the same rules as its CHECK constraint.
 */
export function datasetMetadata(table: PgTable): ColumnMetadata[] {
  const record = tableRecord(table);
  return columnRoles(table).flatMap(({ key, column, role, value }) => {
    if (role === 'key' || role === 'internal') return [];
    const shown = value ?? column;
    const type = columnType(shown);
    if (type === undefined) {
      throw new TypeError(`${record.domain.name}.${record.name}: column ${key} is ${shown.getSQLType()}, which has no metadata type`);
    }
    const own = optionsOfColumn(column);
    const entered = value === undefined ? own : optionsOfColumn(value);
    const item: ColumnMetadata = {
      key,
      role,
      type,
      filters: [...OPERATORS[type]],
      sortable: true,
      group: role !== 'dimension' ? false : type === 'date' || type === 'timestamp' ? ['month', 'year'] : true,
      aggregates: role === 'measure' ? ['sum', 'avg', 'min', 'max'] : [],
      values: valueSet(value, entered),
      measure: own.meta?.measure ?? null,
      pii: entered.meta?.pii ?? null,
      constraints: constraints(column, shown, entered),
    };
    return [item];
  });
}
