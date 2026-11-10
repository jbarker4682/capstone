import { is } from 'drizzle-orm';
import { PgNumeric, type PgColumn, type PgTable } from 'drizzle-orm/pg-core';
import { createInsertSchema } from 'drizzle-zod';
import { z } from 'zod';
import type { ColumnRules, ValueBound } from './column.ts';
import { columnRoles, columnType, type ColumnInfo } from './roles.ts';
import { compareDecimal, numericPattern } from './rules.ts';
import { findRecord, tableRecord } from './table.ts';

/** The values a user may write to a record table, by column key; unknown keys are refused. */
export type ValueSchema = z.ZodObject<Record<string, z.ZodType>, z.core.$strict>;

/** The columns a user writes: dimensions and measures, never keys, identity, or internal columns (contracts/roles.md). */
export function writableColumns(table: PgTable): ColumnInfo[] {
  return columnRoles(table).filter((info) => info.role === 'dimension' || info.role === 'measure');
}

function lengthRules(schema: z.ZodString, rules: ColumnRules): z.ZodType<string> {
  const measured = (value: string) => (rules.trim === true ? value.trim() : value).length;
  const counted = rules.trim === true ? ' after trimming' : '';
  const { minLength, maxLength } = rules;
  let checked: z.ZodType<string> = schema;
  if (minLength !== undefined) {
    checked = checked.refine((value) => measured(value) >= minLength, `must be at least ${minLength} characters${counted}`);
  }
  if (maxLength !== undefined) {
    checked = checked.refine((value) => measured(value) <= maxLength, `must be at most ${maxLength} characters${counted}`);
  }
  if (rules.pattern !== undefined) {
    const pattern = new RegExp(rules.pattern);
    checked = checked.refine((value) => pattern.test(value), 'does not have the expected form');
  }
  return checked;
}

function bounded<T extends string | number>(schema: z.ZodType<T>, rules: ColumnRules | undefined): z.ZodType<T> {
  const within = (bound: ValueBound, side: 1 | -1) => (value: T) => {
    const order = compareDecimal(String(value), bound.value) * side;
    return bound.exclusive ? order > 0 : order >= 0;
  };
  let checked = schema;
  const { minValue, maxValue } = rules ?? {};
  if (minValue !== undefined) {
    checked = checked.refine(within(minValue, 1), `must be ${minValue.exclusive ? 'greater than' : 'at least'} ${minValue.value}`);
  }
  if (maxValue !== undefined) {
    checked = checked.refine(within(maxValue, -1), `must be ${maxValue.exclusive ? 'less than' : 'at most'} ${maxValue.value}`);
  }
  return checked;
}

/** The value set a column takes: a lookup's declared values for a reference to it, else an inline `oneOf`. */
function valueSet(value: PgColumn | undefined, rules: ColumnRules | undefined): readonly string[] | undefined {
  const rows = value === undefined ? undefined : findRecord(value.table)?.lookupRows;
  return rows === undefined ? rules?.oneOf : rows.map((row) => row.value);
}

/**
 * One column's schema from its type and its rules, the same rules as its CHECK constraint, so the server refuses a
 * value before SQL that the database would refuse after. Messages name the rule, never the value (FR-052).
 */
function ruledSchema(info: ColumnInfo, rules: ColumnRules | undefined): z.ZodType | undefined {
  const values = valueSet(info.value, rules);
  if (values !== undefined) {
    const [first, ...rest] = values;
    if (first === undefined) throw new TypeError(`column ${info.key} has an empty value set`);
    return z.enum([first, ...rest], { error: 'must be one of the listed values' });
  }
  const { column } = info;
  switch (columnType(column)) {
    case 'date':
      return z.iso.date({ error: 'must be a date like 2026-11-04' });
    case 'decimal': {
      const pattern =
        is(column, PgNumeric) && column.precision !== undefined ? new RegExp(numericPattern(column.precision, column.scale ?? 0, rules)) : /^-?\d+(\.\d+)?$/;
      // abort: the bounds compare digit by digit, so they run only on a value that passed the pattern
      return bounded(z.string().regex(pattern, { error: 'must be a number with the allowed digits and decimals', abort: true }), rules);
    }
    case 'integer':
      // A value that is not a whole number fails the type check, which zod always aborts on, so the bounds never see it
      return bounded(z.int({ error: 'must be a whole number' }), rules);
    case 'text':
      return rules === undefined ? undefined : lengthRules(z.string(), rules);
    default:
      return undefined;
  }
}

// drizzle-zod's insert rule: a nullable column takes null, and one that is nullable or has a default may be left out
function presence(column: PgColumn, schema: z.ZodType): z.ZodType {
  const nullable = column.notNull ? schema : schema.nullable();
  return !column.notNull || column.hasDefault ? nullable.optional() : nullable;
}

/**
 * The value schema of a record table (contracts/data-access.md `expenseValues`): one field per writable column. A
 * column without rules or a value set keeps `drizzle-zod`'s insert schema; any other is checked by its rules and
 * value set, optional and nullable by the same rule. A reference takes its value (`Food`), which the commands
 * resolve to its key in SQL.
 */
export function valueSchema(table: PgTable): ValueSchema {
  const record = tableRecord(table);
  // drizzle-zod types `shape` from the table's literal columns, which a PgTable does not carry, so fields are read by
  // key and narrowed, as `builtColumn` reads Drizzle's extra-config columns
  const inserted = new Map(Object.entries(createInsertSchema(table).shape));
  const shape: Record<string, z.ZodType> = {};
  for (const info of writableColumns(table)) {
    const ruled = ruledSchema(info, record.columns[info.key]?.rules);
    const field: unknown = ruled === undefined ? inserted.get(info.key) : presence(info.column, ruled);
    if (!(field instanceof z.ZodType)) throw new TypeError(`${record.domain.name}.${record.name}: no schema for ${info.key}`);
    shape[info.key] = field;
  }
  return z.strictObject(shape);
}
