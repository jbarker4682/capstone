import { z } from 'zod';
import { compareDecimal } from './compare-decimal.ts';
import { formatDefault, messageDescriptor, type MessageDescriptor, type Messages } from './message-descriptor.ts';
import { DECIMAL_PATTERN, type ColumnMetadata, type ColumnType, type FieldConstraints } from './metadata.ts';

/** What a form field carries of its column's metadata (the A2UI Form's `fields`): all a value check needs. */
export type FieldMetadata = Pick<ColumnMetadata, 'type' | 'values' | 'constraints'>;

type ValueBound = NonNullable<FieldConstraints['minValue']>;

/** The keys of the field refusals, scoped as the owner's i18n design has them (#239). */
export const fieldMessageKeys = {
  Contracts: {
    Data: {
      Fields: {
        Required: 'contracts.data.fields.required',
        Invalid: 'contracts.data.fields.invalid',
        Unknown: 'contracts.data.fields.unknown',
        NotListed: 'contracts.data.fields.notListed',
        Text: 'contracts.data.fields.text',
        Date: 'contracts.data.fields.date',
        Timestamp: 'contracts.data.fields.timestamp',
        Decimal: 'contracts.data.fields.decimal',
        Integer: 'contracts.data.fields.integer',
        MinLength: 'contracts.data.fields.minLength',
        MinLengthTrimmed: 'contracts.data.fields.minLengthTrimmed',
        MaxLength: 'contracts.data.fields.maxLength',
        MaxLengthTrimmed: 'contracts.data.fields.maxLengthTrimmed',
        Pattern: 'contracts.data.fields.pattern',
        MinValue: 'contracts.data.fields.minValue',
        MinValueExclusive: 'contracts.data.fields.minValueExclusive',
        MaxValue: 'contracts.data.fields.maxValue',
        MaxValueExclusive: 'contracts.data.fields.maxValueExclusive',
      },
    },
  },
};

const KEYS = fieldMessageKeys.Contracts.Data.Fields;

/**
 * The `en-US` text of each field refusal; `{name}` is a value of the descriptor. A refusal names the rule, never the
 * value, which may be personal (FR-052). `Invalid` and `Unknown` are the sanitized text for refusals made by other
 * code (a library's schema, a key the action does not take), so every refusal a user sees is ours.
 */
export const fieldMessages: Messages = {
  [KEYS.Required]: 'is required',
  [KEYS.Invalid]: 'is not a valid value',
  [KEYS.Unknown]: 'is not a field this action takes',
  [KEYS.NotListed]: 'must be one of the listed values',
  [KEYS.Text]: 'must be text',
  [KEYS.Date]: 'must be a date like {example}',
  [KEYS.Timestamp]: 'must be a time like {example}',
  [KEYS.Decimal]: 'must be a number with the allowed digits and decimals',
  [KEYS.Integer]: 'must be a whole number',
  [KEYS.MinLength]: 'must be at least {count} characters',
  [KEYS.MinLengthTrimmed]: 'must be at least {count} characters after trimming',
  [KEYS.MaxLength]: 'must be at most {count} characters',
  [KEYS.MaxLengthTrimmed]: 'must be at most {count} characters after trimming',
  [KEYS.Pattern]: 'does not have the expected form',
  [KEYS.MinValue]: 'must be at least {bound}',
  [KEYS.MinValueExclusive]: 'must be greater than {bound}',
  [KEYS.MaxValue]: 'must be at most {bound}',
  [KEYS.MaxValueExclusive]: 'must be less than {bound}',
};

// A refinement's options: the English for the model and logs, and the descriptor the display layer formats
function refused(descriptor: MessageDescriptor) {
  return { error: formatDefault(descriptor, fieldMessages), params: { message: descriptor } };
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

/** A value's kind (`kind`), the same kind with the rules its constraints add (`ruled`), and a wrong kind's refusal. */
interface ValueKind {
  readonly kind: z.ZodType;
  readonly ruled: z.ZodType;
  readonly refusal: MessageDescriptor;
}

// One entry per column type, so a new type cannot be checked as another. The examples show the form, never a
// user's value
const COLUMN_TYPES: { readonly [Type in ColumnType]: (constraints: FieldConstraints) => ValueKind } = {
  text: (constraints) => ({ kind: z.string(), ruled: lengthRules(z.string(), constraints), refusal: { id: KEYS.Text } }),
  date: () => ({ kind: z.iso.date(), ruled: z.iso.date(), refusal: { id: KEYS.Date, values: { example: '2026-11-04' } } }),
  timestamp: () => {
    const kind = z.iso.datetime({ offset: true });
    return { kind, ruled: kind, refusal: { id: KEYS.Timestamp, values: { example: '2026-11-04T12:00:00Z' } } };
  },
  decimal: (constraints) => {
    const kind = z.string().regex(new RegExp(constraints.pattern ?? DECIMAL_PATTERN));
    return { kind, ruled: bounded(kind, constraints), refusal: { id: KEYS.Decimal } };
  },
  integer: (constraints) => ({ kind: z.int(), ruled: bounded(z.int(), constraints), refusal: { id: KEYS.Integer } }),
};

// The value's kind: its value set, else its column type
function valueKind(field: FieldMetadata): ValueKind {
  const { values } = field;
  if (values === null) {return COLUMN_TYPES[field.type](field.constraints);}
  const [first, ...rest] = values;
  if (first === undefined) {throw new TypeError('a field has an empty value set');}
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
      const refusal = absent ? required : kind.safeParse(context.value).success ? undefined : wrongKind;
      if (refusal !== undefined) {
        context.issues.push({ code: 'custom', input: context.value, message: formatDefault(refusal, fieldMessages), params: { message: refusal } });
      }
    })
    .pipe(ruled);
  return field.constraints.required ? checked : checked.nullable().optional();
}

const refusalParams = z.object({ message: messageDescriptor });

/** The descriptor a `fieldSchema` issue carries, or undefined for an issue some other schema raised. */
export function fieldRefusal(issue: z.core.$ZodIssue): MessageDescriptor | undefined {
  if (issue.code !== 'custom') {return undefined;}
  const parsed = refusalParams.safeParse(issue.params);
  return parsed.success ? parsed.data.message : undefined;
}
