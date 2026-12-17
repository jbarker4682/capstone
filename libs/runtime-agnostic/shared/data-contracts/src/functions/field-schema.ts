import { z } from 'zod';
import { DECIMAL_PATTERN, FIELD_MESSAGE_KEYS, FIELD_MESSAGES } from '../constants.ts';
import type { FieldMetadata, MessageDescriptor } from '../types.ts';
import type { ColumnType, FieldConstraints } from '../zod-schemas/field-constraints.ts';
import { compareDecimal } from './compare-decimal.ts';
import { formatDefault } from './format-default.ts';

type ValueBound = NonNullable<FieldConstraints['minValue']>;

/** A value's kind (`kind`), the same kind with the rules its constraints add (`ruled`), and a wrong kind's refusal. */
interface ValueKind {
  readonly kind: z.ZodType;
  readonly refusal: MessageDescriptor;
  readonly ruled: z.ZodType;
}

const KEYS = FIELD_MESSAGE_KEYS.Contracts.Data.Fields;

// A refinement's options: the English for the model and logs, and the descriptor the display layer formats
function refused(descriptor: MessageDescriptor) {
  return { error: formatDefault(descriptor, FIELD_MESSAGES), params: { message: descriptor } };
}

function lengthRules(schema: z.ZodType<string>, constraints: FieldConstraints): z.ZodType<string> {
  const measured = (value: string) => (constraints.trim ? value.trim() : value).length;
  const { minLength, maxLength, pattern } = constraints;
  let checked = schema;
  if (minLength !== null) {
    const id = constraints.trim ? KEYS.MinLengthTrimmed : KEYS.MinLength;
    checked = checked.refine((value) => measured(value) >= minLength, refused({ id, values: { count: minLength } }));
  }
  if (maxLength !== null) {
    const id = constraints.trim ? KEYS.MaxLengthTrimmed : KEYS.MaxLength;
    checked = checked.refine((value) => measured(value) <= maxLength, refused({ id, values: { count: maxLength } }));
  }
  if (pattern !== null) {
    const expression = new RegExp(pattern);
    checked = checked.refine((value) => expression.test(value), refused({ id: KEYS.Pattern }));
  }
  return checked;
}

function bounded(schema: z.ZodType, constraints: FieldConstraints): z.ZodType {
  const within = (bound: ValueBound, side: 1 | -1) => (value: unknown) => {
    const order = compareDecimal(String(value), bound.value) * side;
    return bound.exclusive ? order > 0 : order >= 0;
  };
  let checked = schema;
  const { minValue, maxValue } = constraints;
  if (minValue !== null) {
    const id = minValue.exclusive ? KEYS.MinValueExclusive : KEYS.MinValue;
    checked = checked.refine(within(minValue, 1), refused({ id, values: { bound: minValue.value } }));
  }
  if (maxValue !== null) {
    const id = maxValue.exclusive ? KEYS.MaxValueExclusive : KEYS.MaxValue;
    checked = checked.refine(within(maxValue, -1), refused({ id, values: { bound: maxValue.value } }));
  }
  return checked;
}

// One entry per column type, so a new type cannot be checked as another. The examples show the form, never a
// user's value
const COLUMN_TYPES: { readonly [Type in ColumnType]: (constraints: FieldConstraints) => ValueKind } = {
  text: (constraints) => ({
    kind: z.string(),
    ruled: lengthRules(z.string(), constraints),
    refusal: { id: KEYS.Text },
  }),
  date: () => ({
    kind: z.iso.date(),
    ruled: z.iso.date(),
    refusal: { id: KEYS.Date, values: { example: '2026-11-04' } },
  }),
  timestamp: () => {
    const kind = z.iso.datetime({ offset: true });
    return {
      kind,
      ruled: kind,
      refusal: { id: KEYS.Timestamp, values: { example: '2026-11-04T12:00:00Z' } },
    };
  },
  decimal: (constraints) => {
    const kind = z.string().regex(new RegExp(constraints.pattern ?? DECIMAL_PATTERN));
    return {
      kind,
      ruled: bounded(kind, constraints),
      refusal: { id: KEYS.Decimal },
    };
  },
  integer: (constraints) => ({
    kind: z.int(),
    ruled: bounded(z.int(), constraints),
    refusal: { id: KEYS.Integer },
  }),
};

// The value's kind: its value set, else its column type
function valueKind(field: FieldMetadata): ValueKind {
  const { values } = field;
  if (values === null) {
    return COLUMN_TYPES[field.type](field.constraints);
  }
  const [first, ...rest] = values;
  if (first === undefined) {
    throw new TypeError('a field has an empty value set');
  }
  const kind = z.enum([first, ...rest]);
  return { kind, ruled: kind, refusal: { id: KEYS.NotListed } };
}

/**
 * The check of one form field from its metadata, the same rules as its column's CHECK constraint, so the browser and
 * the server refuse the same values (ADR 0069). A field that is not required takes null or may be left out.
 *
 * Every refusal is a custom issue whose `params.message` is its descriptor (read it with `fieldRefusal`) and whose
 * `message` is that descriptor's English. A value of the wrong kind is refused by a check in front of the typed one,
 * which reuses the typed schema itself, so each rule is written once; the typed schema stays the output, so its JSON
 * Schema still describes the field.
 */
export function fieldSchema(field: FieldMetadata): z.ZodType {
  const { kind, ruled, refusal: wrongKind } = valueKind(field);
  const required: MessageDescriptor = { id: KEYS.Required };
  const checked = z
    .unknown()
    .check((context) => {
      const absent = context.value === undefined || context.value === null;
      const refusal = absent
        ? required
        : kind.safeParse(context.value).success
          ? undefined
          : wrongKind;
      if (refusal !== undefined) {
        context.issues.push({
          code: 'custom',
          input: context.value,
          message: formatDefault(refusal, FIELD_MESSAGES),
          params: { message: refusal },
        });
      }
    })
    .pipe(ruled);
  return field.constraints.required
    ? checked
    : checked.nullable().optional();
}
