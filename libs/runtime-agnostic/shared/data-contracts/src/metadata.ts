import { z } from 'zod';

/** Value types after deduction; dates, timestamps, decimals, and large integers still travel as strings (contracts/data-access.md). */
export const columnType = z.enum(['text', 'date', 'timestamp', 'decimal', 'integer']);
export type ColumnType = z.infer<typeof columnType>;

/** Every column's deduced role (data-model.md "Column roles"); `key` and `internal` columns are never shown to users. */
export const columnRole = z.enum(['dimension', 'measure', 'audit_time', 'audit_user', 'key', 'internal']);
export type ColumnRole = z.infer<typeof columnRole>;

const visibleRole = columnRole.exclude(['key', 'internal']);

export const filterOperator = z.enum(['eq', 'in', 'range', 'contains', 'like']);
export type FilterOperator = z.infer<typeof filterOperator>;

/** Aggregates a column can allow; `count` is always available, so it is not listed per column. */
export const aggregate = z.enum(['sum', 'avg', 'min', 'max']);
export type Aggregate = z.infer<typeof aggregate>;

export const datePart = z.enum(['month', 'year']);
export type DatePart = z.infer<typeof datePart>;

/** A measure's unit, declared in the column's `meta`; one fixed currency in spec 011. */
export const measureUnit = z.strictObject({ unit: z.literal('currency'), currency: z.string().regex(/^[A-Z]{3}$/) });
export type MeasureUnit = z.infer<typeof measureUnit>;

/** A bound on a number's value, as a decimal string; `exclusive` makes it strict. */
const valueBound = z.strictObject({ value: z.string().min(1), exclusive: z.boolean() });

/**
 * Constraints generated from a column's definition and checks, so any client can validate any dataset's form.
 * Every field is present (null when the column has none), so clients never guess at a missing key. Lengths are for
 * text and count after trimming both ends when `trim` is true (the value is stored as given); `minValue` and
 * `maxValue` are for numbers, as decimal strings, so a money bound never passes through a JavaScript number. The
 * value set is the column's `values`.
 */
export const fieldConstraints = z.strictObject({
  required: z.boolean(),
  minLength: z.int().nonnegative().nullable(),
  maxLength: z.int().positive().nullable(),
  trim: z.boolean(),
  minValue: valueBound.nullable(),
  maxValue: valueBound.nullable(),
  pattern: z.string().min(1).nullable(),
});
export type FieldConstraints = z.infer<typeof fieldConstraints>;

/**
 * One visible column of a dataset as plain data (contracts/schema-dsl.md "Metadata"). No label: the UI owns labels.
 * A reference is listed under its own key with the referenced value column's type and value set.
 */
export const columnMetadata = z.strictObject({
  key: z.string().min(1),
  role: visibleRole,
  type: columnType,
  filters: z.array(filterOperator),
  sortable: z.boolean(),
  group: z.union([z.boolean(), z.array(datePart).min(1)]),
  aggregates: z.array(aggregate),
  /** The value set: an inline list or a lookup's declared values; null for an open set such as user names. */
  values: z.array(z.string()).nullable(),
  measure: measureUnit.nullable(),
  pii: z.literal('possible').nullable(),
  constraints: fieldConstraints,
});
export type ColumnMetadata = z.infer<typeof columnMetadata>;
