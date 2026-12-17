import { z } from 'zod';
import { DECIMAL_PATTERN } from '../constants.ts';
import { compareDecimal } from '../functions/compare-decimal.ts';

/** Value types after deduction; dates, timestamps, decimals, and large integers still travel as strings (contracts/data-access.md). */
export const columnType = z.enum(['text', 'date', 'timestamp', 'decimal', 'integer']);
export type ColumnType = z.infer<typeof columnType>;

/** Every column's deduced role (data-model.md "Column roles"); `key` and `internal` columns are never shown to users. */
export const columnRole = z.enum(['dimension', 'measure', 'audit_time', 'audit_user', 'key', 'internal']);
export type ColumnRole = z.infer<typeof columnRole>;

export const filterOperator = z.enum(['eq', 'in', 'range', 'contains', 'like']);
export type FilterOperator = z.infer<typeof filterOperator>;

/** Aggregates a column can allow; `count` is always available, so it is not listed per column. */
export const aggregate = z.enum(['sum', 'avg', 'min', 'max']);
export type Aggregate = z.infer<typeof aggregate>;

/** How a date column groups: `week` is the ISO 8601 week, Monday to Sunday (#123). */
export const datePart = z.enum(['week', 'month', 'year']);
export type DatePart = z.infer<typeof datePart>;

/** A measure's unit, declared in the column's `meta`; one fixed currency in spec 011. */
export const measureUnit = z.strictObject({
  unit: z.literal('currency'),
  currency: z.string().regex(/^[A-Z]{3}$/),
});
export type MeasureUnit = z.infer<typeof measureUnit>;

/** A bound on a number's value, as a decimal string; `exclusive` makes it strict. */
const valueBound = z.strictObject({
  value: z.string().regex(new RegExp(DECIMAL_PATTERN)),
  exclusive: z.boolean(),
});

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
