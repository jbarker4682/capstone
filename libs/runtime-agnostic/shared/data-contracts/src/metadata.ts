import { z } from 'zod';
import { compareDecimal } from './compare-decimal.ts';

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

/** How a date column groups: `week` is the ISO 8601 week, Monday to Sunday (#123). */
export const datePart = z.enum(['week', 'month', 'year']);
export type DatePart = z.infer<typeof datePart>;

/** A measure's unit, declared in the column's `meta`; one fixed currency in spec 011. */
export const measureUnit = z.strictObject({ unit: z.literal('currency'), currency: z.string().regex(/^[A-Z]{3}$/) });
export type MeasureUnit = z.infer<typeof measureUnit>;

/** A decimal's digits when its column declares no pattern of its own: an optional minus, digits, and optional decimals. */
export const DECIMAL_PATTERN = '^-?\\d+(\\.\\d+)?$';

/** A bound on a number's value, as a decimal string; `exclusive` makes it strict. */
const valueBound = z.strictObject({ value: z.string().regex(new RegExp(DECIMAL_PATTERN)), exclusive: z.boolean() });

function compiles(pattern: string): boolean {
  try {
    new RegExp(pattern);
    return true;
  } catch {
    return false;
  }
}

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
  pattern: z.string().min(1).refine(compiles, 'must be a regular expression').nullable(),
})
  // Constraints some value can keep: a check no value passes would refuse every value with a misleading reason
  .superRefine((constraints, context) => {
    const { minLength, maxLength, minValue, maxValue } = constraints;
    if (minLength !== null && maxLength !== null && minLength > maxLength) {
      context.addIssue({ code: 'custom', path: ['minLength'], message: 'must not be above maxLength' });
    }
    if (minValue !== null && maxValue !== null && compareDecimal(minValue.value, maxValue.value) > 0) {
      context.addIssue({ code: 'custom', path: ['minValue'], message: 'must not be above maxValue' });
    }
  });
export type FieldConstraints = z.infer<typeof fieldConstraints>;

/** The constraints that apply to some column types only. */
type TypedConstraint = 'minLength' | 'maxLength' | 'minValue' | 'maxValue' | 'pattern';

const TYPED_CONSTRAINTS: readonly TypedConstraint[] = ['minLength', 'maxLength', 'minValue', 'maxValue', 'pattern'];

// Which constraints each type takes: lengths for text, value bounds for numbers, a pattern for text and decimals
const TYPE_CONSTRAINTS: { readonly [Type in ColumnType]: readonly TypedConstraint[] } = {
  text: ['minLength', 'maxLength', 'pattern'],
  date: [],
  timestamp: [],
  decimal: ['minValue', 'maxValue', 'pattern'],
  integer: ['minValue', 'maxValue'],
};

/**
 * A field's constraints fit its type: a length on a date or a bound on text would be a rule no check applies. Shared
 * by every schema that carries a type with its constraints (a column, a Form field).
 */
export function constraintsFitType(field: { readonly type: ColumnType; readonly constraints: FieldConstraints }, context: z.RefinementCtx): void {
  const allowed = TYPE_CONSTRAINTS[field.type];
  for (const key of TYPED_CONSTRAINTS) {
    if (field.constraints[key] !== null && !allowed.includes(key)) {
      context.addIssue({ code: 'custom', path: ['constraints', key], message: `does not apply to a ${field.type} column` });
    }
  }
}

const NUMBERS: readonly ColumnType[] = ['decimal', 'integer'];
const TIMES: readonly ColumnType[] = ['date', 'timestamp'];

/**
 * A column's summary options fit its type, as its constraints do: a sum, an average or a unit only for numbers, a
 * date part only for dates and times. A client builds queries and labels from these, so a mismatch would offer one
 * that cannot run.
 */
function summaryFitsType(
  column: { readonly type: ColumnType; readonly group: boolean | readonly DatePart[]; readonly aggregates: readonly Aggregate[]; readonly measure: MeasureUnit | null },
  context: z.RefinementCtx,
): void {
  const fails = (path: string, what: string) => context.addIssue({ code: 'custom', path: [path], message: `${what} does not apply to a ${column.type} column` });
  if (Array.isArray(column.group) && !TIMES.includes(column.type)) {fails('group', 'a date part');}
  for (const fn of column.aggregates) {if ((fn === 'sum' || fn === 'avg') && !NUMBERS.includes(column.type)) {fails('aggregates', fn);}}
  if (column.measure !== null && !NUMBERS.includes(column.type)) {fails('measure', 'a unit');}
}

/**
 * One visible column of a dataset as plain data (contracts/schema-dsl.md "Metadata"). No label text: `messageKey`
 * names the column's label, which the UI formats from the domain's messages (#328). A reference is listed under its
 * own key with the referenced value column's type and value set.
 */
export const columnMetadata = z.strictObject({
  key: z.string().min(1),
  /** The label's message key, set by the schema helpers: `data.<dataset>.<column>`, or `data.audit.<column>`. */
  messageKey: z.string().min(1),
  role: visibleRole,
  type: columnType,
  filters: z.array(filterOperator),
  sortable: z.boolean(),
  group: z.union([z.boolean(), z.array(datePart).min(1)]),
  aggregates: z.array(aggregate),
  /**
   * The value set: an inline list or a lookup's declared values; null for an open set such as user names. Each value is
   * non-empty and listed once, since a Form uses it as its choice's id.
   */
  values: z.array(z.string().min(1)).min(1).refine((items) => new Set(items).size === items.length, 'a value set lists each value once').nullable(),
  measure: measureUnit.nullable(),
  pii: z.literal('possible').nullable(),
  constraints: fieldConstraints,
}).superRefine((column, context) => {
  constraintsFitType(column, context);
  summaryFitsType(column, context);
});
export type ColumnMetadata = z.infer<typeof columnMetadata>;

/**
 * A check a column `CHECK` cannot make, declared on an action (ADR 0069): `maxDate` with `today` refuses a date after
 * today in the owner's time zone, which changes every day.
 */
export const actionRule = z.strictObject({ field: z.string().min(1), kind: z.literal('maxDate'), bound: z.literal('today') });
export type ActionRule = z.infer<typeof actionRule>;

/**
 * A published action as plain data: the model names it in a Form, and the browser builds the Form from its fields.
 * Only `create` is published; a `system-create` action is server code's own and never listed (ADR 0070). The field
 * keys are the dataset's writable columns.
 */
export const actionMetadata = z.strictObject({
  name: z.string().min(1),
  kind: z.literal('create'),
  fieldKeys: z.array(z.string().min(1)).min(1),
  rules: z.array(actionRule),
});
export type ActionMetadata = z.infer<typeof actionMetadata>;

/**
 * One dataset as `describe_datasets` lists it: its visible columns, the actions that write it, and whether its rows
 * keep a change history (a change table), which a client may then offer per row.
 */
export const datasetMetadata = z.strictObject({ columns: z.array(columnMetadata), actions: z.array(actionMetadata), history: z.boolean() });
export type DatasetMetadata = z.infer<typeof datasetMetadata>;
