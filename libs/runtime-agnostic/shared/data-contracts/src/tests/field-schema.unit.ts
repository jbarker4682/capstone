import { generate, randomSource, type RandomSource } from 'tools-test-isolated/generate';
import { z } from 'zod';
import {
  columnType,
  fieldConstraints,
  fieldMessageKeys,
  fieldMessages,
  fieldRefusal,
  fieldSchema,
  formatDefault,
  type ColumnType,
  type FieldConstraints,
  type FieldMetadata,
  type MessageDescriptor,
} from '../index.ts';

const SEEDS: readonly number[] = Array.from({ length: 12 }, (_, index) => index + 1);
const KEYS = fieldMessageKeys.Contracts.Data.Fields;

// The constraints a column may leave out (null), read from the contract rather than listed here
const OPTIONAL_CONSTRAINTS = Object.entries(fieldConstraints.shape)
  .filter(([, schema]) => schema.safeParse(null).success)
  .map(([key]) => key);

/** Generated constraints with none of the optional ones, so each test adds exactly the rules it is about. */
function bareConstraints(seed: number, extra: Partial<FieldConstraints> = {}): FieldConstraints {
  const overrides = Object.fromEntries(OPTIONAL_CONSTRAINTS.map((key) => [`/${key}`, () => null]));
  const generated = fieldConstraints.parse(generate(fieldConstraints, { seed, overrides }));
  return fieldConstraints.parse({ ...generated, ...extra });
}

const field = (type: ColumnType, constraints: FieldConstraints, values: string[] | null = null): FieldMetadata => ({ type, values, constraints });

/**
 * The descriptors a value is refused with, checking what every refusal promises: a custom issue carrying its
 * descriptor, whose message is that descriptor's English.
 */
function refusals(metadata: FieldMetadata, value: unknown): MessageDescriptor[] {
  const result = fieldSchema(metadata).safeParse(value);
  if (result.success) {return [];}
  return result.error.issues.map((issue) => {
    expect(issue.code).toBe('custom');
    const descriptor = fieldRefusal(issue);
    if (descriptor === undefined) {throw new Error(`issue without a descriptor: ${issue.message}`);}
    expect(issue.message).toBe(formatDefault(descriptor, fieldMessages));
    return descriptor;
  });
}

const accepted = (metadata: FieldMetadata, value: unknown) => expect(refusals(metadata, value)).toEqual([]);

/** The column types that take value bounds (the published contract: bounds are for numbers). */
const NUMBER_TYPES: readonly ColumnType[] = ['decimal', 'integer'];

// A value of another kind per column type, and the refusal it gets (the published message keys)
const WRONG_KIND: { readonly [Type in ColumnType]: { readonly refusal: string; readonly value: (random: RandomSource) => unknown } } = {
  text: { refusal: KEYS.Text, value: (random) => random.int(-100, 100) },
  date: { refusal: KEYS.Date, value: (random) => random.word() },
  // A calendar date has no time, so it is not a timestamp
  timestamp: { refusal: KEYS.Timestamp, value: (random) => random.date() },
  // A JavaScript number, not a decimal string
  decimal: { refusal: KEYS.Decimal, value: (random) => random.int(1, 100) },
  integer: { refusal: KEYS.Integer, value: (random) => random.int(-100, 100) + 0.5 },
};

for (const seed of SEEDS) {
  describe(`fieldSchema (seed ${seed})`, () => {
    it.each(columnType.options)('takes a %s value generated from its own schema', (type) => {
      // The typed schema stays the output, so its JSON Schema describes the field well enough to generate from
      const metadata = field(type, bareConstraints(seed, { required: true }));
      const value = generate(fieldSchema(metadata), { seed });
      expect(value).not.toBeNull();
      accepted(metadata, value);
    });

    it.each(columnType.options)('refuses a value of another kind for a %s field with its type refusal', (type) => {
      const random = randomSource(seed);
      const metadata = field(type, bareConstraints(seed, { required: true }));
      const [refusal] = refusals(metadata, WRONG_KIND[type].value(random));
      expect(refusal?.id).toBe(WRONG_KIND[type].refusal);
      // An example in the refusal is a value the field takes
      const example = refusal?.values?.['example'];
      if (example !== undefined) {accepted(metadata, example);}
    });

    it('refuses a required field that is missing or null, and lets any other be null or left out', () => {
      const random = randomSource(seed);
      const type = random.pick(columnType.options);
      const required = field(type, bareConstraints(seed, { required: true }));
      for (const value of [null, undefined]) {expect(refusals(required, value)).toEqual([{ id: KEYS.Required }]);}
      const key = random.key();
      const parsed = z.strictObject({ [key]: fieldSchema(required) }).safeParse({});
      expect(parsed.success).toBe(false);
      expect(parsed.error?.issues.map((issue) => [issue.path, fieldRefusal(issue)])).toEqual([[[key], { id: KEYS.Required }]]);
      const optional = field(type, bareConstraints(seed, { required: false }));
      for (const value of [null, undefined]) {accepted(optional, value);}
    });

    it('takes a listed value only, whatever the column type', () => {
      const random = randomSource(seed);
      const values = [...new Set(Array.from({ length: random.int(1, 5) }, () => random.word()))];
      const metadata = field(random.pick(columnType.options), bareConstraints(seed, { required: true }), values);
      for (const value of values) {accepted(metadata, value);}
      expect(refusals(metadata, `${random.pick(values)}${random.int(0, 9)}`)).toEqual([{ id: KEYS.NotListed }]);
    });

    it('counts text length within its bounds, after trimming when trim is set', () => {
      const random = randomSource(seed);
      const minLength = random.int(1, 8);
      const maxLength = minLength + random.int(0, 8);
      const trim = random.bool();
      const metadata = field('text', bareConstraints(seed, { required: true, minLength, maxLength, trim }));
      accepted(metadata, random.word(minLength, minLength));
      accepted(metadata, random.word(maxLength, maxLength));
      const tooShort = { id: trim ? KEYS.MinLengthTrimmed : KEYS.MinLength, values: { count: minLength } };
      const tooLong = { id: trim ? KEYS.MaxLengthTrimmed : KEYS.MaxLength, values: { count: maxLength } };
      expect(refusals(metadata, random.word(minLength - 1, minLength - 1))).toEqual([tooShort]);
      expect(refusals(metadata, random.word(maxLength + 1, maxLength + 1))).toEqual([tooLong]);
      // Spaces at the ends count only when the field does not trim
      const padded = ` ${random.word(maxLength, maxLength)} `;
      expect(refusals(metadata, padded)).toEqual(trim ? [] : [tooLong]);
      if (trim) {expect(refusals(metadata, ' '.repeat(maxLength))).toEqual([tooShort]);}
    });

    it('takes text that matches its pattern only', () => {
      const random = randomSource(seed);
      const length = random.int(1, 6);
      const metadata = field('text', bareConstraints(seed, { required: true, pattern: `^[a-z]{${length}}$` }));
      const value = random.word(length, length);
      accepted(metadata, value);
      expect(refusals(metadata, value.toUpperCase())).toEqual([{ id: KEYS.Pattern }]);
    });

    it.each(NUMBER_TYPES)('keeps a %s within its inclusive or exclusive bounds', (type) => {
      const random = randomSource(seed);
      const low = random.int(-50, 50);
      const high = low + random.int(2, 50);
      const [lowExclusive, highExclusive] = [random.bool(), random.bool()];
      const minValue = { value: String(low), exclusive: lowExclusive };
      const maxValue = { value: String(high), exclusive: highExclusive };
      const metadata = field(type, bareConstraints(seed, { required: true, minValue, maxValue }));
      const valueOf = (number: number): string | number => (type === 'decimal' ? String(number) : number);
      const belowLow = { id: lowExclusive ? KEYS.MinValueExclusive : KEYS.MinValue, values: { bound: minValue.value } };
      const aboveHigh = { id: highExclusive ? KEYS.MaxValueExclusive : KEYS.MaxValue, values: { bound: maxValue.value } };
      accepted(metadata, valueOf(low + 1));
      accepted(metadata, valueOf(high - 1));
      expect(refusals(metadata, valueOf(low))).toEqual(lowExclusive ? [belowLow] : []);
      expect(refusals(metadata, valueOf(high))).toEqual(highExclusive ? [aboveHigh] : []);
      expect(refusals(metadata, valueOf(low - 1))).toEqual([belowLow]);
      expect(refusals(metadata, valueOf(high + 1))).toEqual([aboveHigh]);
    });

    it('compares a decimal with its bound exactly, past what a JavaScript number holds', () => {
      const random = randomSource(seed);
      const high = random.int(0, 1000);
      const metadata = field('decimal', bareConstraints(seed, { required: true, maxValue: { value: String(high), exclusive: false } }));
      // As a number this rounds to the bound itself
      const justAbove = `${high}.${'0'.repeat(random.int(16, 30))}1`;
      expect(refusals(metadata, justAbove)).toEqual([{ id: KEYS.MaxValue, values: { bound: String(high) } }]);
    });

    it("takes a decimal in its column's own pattern, and refuses other digits as the wrong kind", () => {
      const random = randomSource(seed);
      const [wholeDigits, decimals] = [random.int(1, 5), random.int(1, 3)];
      const metadata = field('decimal', bareConstraints(seed, { required: true, pattern: `^\\d{1,${wholeDigits}}(\\.\\d{1,${decimals}})?$` }));
      const whole = String(random.int(1, 9)).repeat(wholeDigits);
      accepted(metadata, `${whole}.${'5'.repeat(decimals)}`);
      expect(refusals(metadata, `${whole}.${'5'.repeat(decimals + 1)}`)).toEqual([{ id: KEYS.Decimal }]);
    });

    it('names the rule in its messages, never the value', () => {
      const random = randomSource(seed);
      const metadata = field('text', bareConstraints(seed, { required: true, maxLength: random.int(1, 4) }));
      const value = `${random.key()}${random.key()}`;
      const result = fieldSchema(metadata).safeParse(value);
      expect(result.success).toBe(false);
      for (const issue of result.error?.issues ?? []) {expect(issue.message).not.toContain(value);}
    });
  });
}

describe('fieldRefusal', () => {
  it('reads no descriptor from an issue another schema raised', () => {
    const random = randomSource(1);
    const [typeIssue] = z.string().safeParse(random.int(0, 9)).error?.issues ?? [];
    const [customIssue] = z.string().refine(() => false).safeParse(random.word()).error?.issues ?? [];
    if (typeIssue === undefined || customIssue === undefined) {throw new Error('both schemas refuse their value');}
    expect(fieldRefusal(typeIssue)).toBeUndefined();
    expect(fieldRefusal(customIssue)).toBeUndefined();
  });
});

describe('the field refusals', () => {
  it('have English for every key, and no text without a key', () => {
    expect(Object.keys(fieldMessages).sort()).toEqual(Object.values(KEYS).sort());
  });

  it('refuse to build a field with an empty value set', () => {
    expect(() => fieldSchema(field(randomSource(1).pick(columnType.options), bareConstraints(1), []))).toThrow(TypeError);
  });
});
