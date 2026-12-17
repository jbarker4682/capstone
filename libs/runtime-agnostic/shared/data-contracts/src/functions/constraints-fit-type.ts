import type { z } from 'zod';
import type { ColumnType, FieldConstraints } from '../zod-schemas/field-constraints.ts';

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
