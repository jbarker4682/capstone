import { generate, randomSource, type RandomSource } from 'tools-test-isolated/generate';
import {
  actionMetadata,
  actionRule,
  aggregate,
  columnMetadata,
  columnType,
  datasetMetadata,
  datePart,
  fieldConstraints,
  filterOperator,
  type ActionMetadata,
  type ColumnMetadata,
  type ColumnType,
  type FieldConstraints,
} from '../index.ts';

const SEEDS: readonly number[] = Array.from({ length: 10 }, (_, index) => index + 1);

// The constraints a column may leave out (null), read from the contract rather than listed here
const OPTIONAL_CONSTRAINTS = Object.entries(fieldConstraints.shape)
  .filter(([, schema]) => schema.safeParse(null).success)
  .map(([key]) => key);

/** A generated column of `type` with none of the optional constraints, so each test adds the ones it is about. */
function columnOf(seed: number, type: ColumnType): ColumnMetadata {
  const overrides = Object.fromEntries([['/type', () => type], ...OPTIONAL_CONSTRAINTS.map((key) => [`/constraints/${key}`, () => null])]);
  return columnMetadata.parse(generate(columnMetadata, { seed, overrides }));
}

// Tests pass constraints the contract refuses, so the overrides are any record, checked only by the parse
const withConstraints = (column: ColumnMetadata, constraints: Readonly<Record<string, unknown>>) => ({
  ...column,
  constraints: { ...column.constraints, ...constraints },
});

/** A word that is none of `options`. */
const outside = (random: RandomSource, options: readonly string[]) => `${random.pick(options)}${random.key()}`;

/** Which constraint a column type takes (the published contract: lengths for text, bounds for numbers, a pattern for text and decimals). */
const FITS: readonly { readonly type: ColumnType; readonly constraint: Partial<FieldConstraints>; readonly fits: boolean }[] = [
  { type: 'text', constraint: { minLength: 1 }, fits: true },
  { type: 'text', constraint: { pattern: '^[a-z]+$' }, fits: true },
  { type: 'text', constraint: { minValue: { value: '1', exclusive: false } }, fits: false },
  { type: 'decimal', constraint: { pattern: '^\\d+$' }, fits: true },
  { type: 'decimal', constraint: { maxValue: { value: '1', exclusive: true } }, fits: true },
  { type: 'decimal', constraint: { maxLength: 4 }, fits: false },
  { type: 'integer', constraint: { minValue: { value: '1', exclusive: false } }, fits: true },
  { type: 'integer', constraint: { pattern: '^\\d+$' }, fits: false },
  { type: 'date', constraint: { minLength: 1 }, fits: false },
  { type: 'date', constraint: { pattern: '^\\d+$' }, fits: false },
  { type: 'timestamp', constraint: { maxValue: { value: '1', exclusive: false } }, fits: false },
];

for (const seed of SEEDS) {
  describe(`column metadata (seed ${seed})`, () => {
    it('takes a column generated from the contract, as given', () => {
      const column = columnMetadata.parse(generate(columnMetadata, { seed }));
      expect(columnMetadata.parse(column)).toEqual(column);
    });

    it.each(columnType.options)('takes a %s column with no optional constraints', (type) => {
      expect(columnOf(seed, type).type).toBe(type);
    });

    it('requires every field and every constraint, null when the column has none', () => {
      const column = columnOf(seed, randomSource(seed).pick(columnType.options));
      for (const key of Object.keys(columnMetadata.shape)) {
        expect(columnMetadata.safeParse(Object.fromEntries(Object.entries(column).filter(([name]) => name !== key))).success).toBe(false);
      }
      for (const key of Object.keys(fieldConstraints.shape)) {
        const constraints = Object.fromEntries(Object.entries(column.constraints).filter(([name]) => name !== key));
        expect(columnMetadata.safeParse({ ...column, constraints }).success).toBe(false);
      }
    });

    it('has no field the contract does not list, such as a label', () => {
      const random = randomSource(seed);
      const column = columnOf(seed, random.pick(columnType.options));
      expect(columnMetadata.safeParse({ ...column, [`${random.key()}Extra`]: random.word() }).success).toBe(false);
      expect(columnMetadata.safeParse(withConstraints(column, { [`${random.key()}Extra`]: random.word() })).success).toBe(false);
    });

    it('refuses a key or internal column, which is never shown', () => {
      const column = columnOf(seed, randomSource(seed).pick(columnType.options));
      for (const role of ['key', 'internal']) {expect(columnMetadata.safeParse({ ...column, role }).success).toBe(false);}
    });

    it('refuses a type, operator, date part, or aggregate outside its list, and count as a column aggregate', () => {
      const random = randomSource(seed);
      const column = columnOf(seed, random.pick(columnType.options));
      expect(columnMetadata.safeParse({ ...column, type: outside(random, columnType.options) }).success).toBe(false);
      expect(columnMetadata.safeParse({ ...column, filters: [outside(random, filterOperator.options)] }).success).toBe(false);
      expect(columnMetadata.safeParse({ ...column, group: [outside(random, datePart.options)] }).success).toBe(false);
      expect(columnMetadata.safeParse({ ...column, aggregates: [outside(random, aggregate.options)] }).success).toBe(false);
      expect(columnMetadata.safeParse({ ...column, aggregates: ['count'] }).success).toBe(false);
    });

    it('takes a currency as a three-letter code only', () => {
      const random = randomSource(seed);
      const column = columnOf(seed, 'decimal');
      const currency = random.word(3, 3).toUpperCase();
      expect(columnMetadata.safeParse({ ...column, measure: { unit: 'currency', currency } }).success).toBe(true);
      expect(columnMetadata.safeParse({ ...column, measure: { unit: 'currency', currency: currency.toLowerCase() } }).success).toBe(false);
      expect(columnMetadata.safeParse({ ...column, measure: { unit: random.word(), currency } }).success).toBe(false);
    });

    it('keeps value bounds as decimal strings, never numbers or other text', () => {
      const random = randomSource(seed);
      const column = columnOf(seed, 'decimal');
      for (const key of ['minValue', 'maxValue']) {
        expect(columnMetadata.safeParse(withConstraints(column, { [key]: { value: random.int(0, 99), exclusive: random.bool() } })).success).toBe(false);
        expect(columnMetadata.safeParse(withConstraints(column, { [key]: { value: random.word(), exclusive: random.bool() } })).success).toBe(false);
      }
    });

    it('takes a whole-number length and trim as a flag', () => {
      const random = randomSource(seed);
      const column = columnOf(seed, 'text');
      expect(columnMetadata.safeParse(withConstraints(column, { minLength: random.int(0, 9) + 0.5 })).success).toBe(false);
      expect(columnMetadata.safeParse({ ...column, constraints: { ...column.constraints, trim: null } }).success).toBe(false);
    });

    it('refuses constraints no value could keep: a pattern that does not compile, and a lower bound above the upper', () => {
      const random = randomSource(seed);
      const text = columnOf(seed, 'text');
      expect(columnMetadata.safeParse(withConstraints(text, { pattern: `(${random.word()}` })).success).toBe(false);
      const minLength = random.int(2, 20);
      expect(columnMetadata.safeParse(withConstraints(text, { minLength, maxLength: minLength - 1 })).success).toBe(false);
      expect(columnMetadata.safeParse(withConstraints(text, { minLength, maxLength: minLength })).success).toBe(true);
      const decimal = columnOf(seed, 'decimal');
      const low = random.int(-50, 50);
      const bounds = (high: number) => ({ minValue: { value: String(low), exclusive: false }, maxValue: { value: String(high), exclusive: false } });
      expect(columnMetadata.safeParse(withConstraints(decimal, bounds(low - random.int(1, 9)))).success).toBe(false);
      expect(columnMetadata.safeParse(withConstraints(decimal, bounds(low))).success).toBe(true);
    });

    it('refuses an empty value set, an empty value, and a value listed twice, since a Form uses each as a choice id', () => {
      const random = randomSource(seed);
      const column = columnOf(seed, random.pick(columnType.options));
      const values = [...new Set(Array.from({ length: random.int(1, 4) }, () => random.word()))];
      expect(columnMetadata.safeParse({ ...column, values: [] }).success).toBe(false);
      expect(columnMetadata.safeParse({ ...column, values }).success).toBe(true);
      expect(columnMetadata.safeParse({ ...column, values: [...values, ''] }).success).toBe(false);
      expect(columnMetadata.safeParse({ ...column, values: [...values, random.pick(values)] }).success).toBe(false);
    });

    it.each(FITS)('takes $constraint on a $type column only when it fits the type ($fits)', ({ type, constraint, fits }) => {
      const parsed = columnMetadata.safeParse(withConstraints(columnOf(seed, type), constraint));
      expect(parsed.success).toBe(fits);
      const [key] = Object.keys(constraint);
      if (!fits) {expect(parsed.error?.issues.map((issue) => issue.path)).toEqual([['constraints', key]]);}
    });
  });

  describe(`action metadata (seed ${seed})`, () => {
    const action = (): ActionMetadata => actionMetadata.parse(generate(actionMetadata, { seed }));

    it('takes a create action generated from the contract, as given', () => {
      const generated = action();
      expect(actionMetadata.parse(generated)).toEqual(generated);
    });

    it('publishes create actions only, never a system-create one', () => {
      expect(actionMetadata.safeParse({ ...action(), kind: 'system-create' }).success).toBe(false);
    });

    it('needs at least one field and a rule of a known kind', () => {
      const random = randomSource(seed);
      const generated = action();
      expect(actionMetadata.safeParse({ ...generated, fieldKeys: [] }).success).toBe(false);
      const rule = actionRule.parse(generate(actionRule, { seed }));
      const kinds = [...actionRule.shape.kind.values];
      expect(actionMetadata.safeParse({ ...generated, rules: [{ ...rule, kind: outside(random, kinds) }] }).success).toBe(false);
    });
  });

  describe(`dataset metadata (seed ${seed})`, () => {
    it('holds its columns, the actions that write them, and whether it keeps history, and nothing else', () => {
      const random = randomSource(seed);
      const columns = Array.from({ length: random.int(1, 4) }, (_, index) => columnOf(seed * 10 + index, random.pick(columnType.options)));
      const written = actionMetadata.parse(generate(actionMetadata, { seed, overrides: { '/fieldKeys': () => columns.map((column) => column.key) } }));
      const dataset = { columns, actions: [written], history: random.bool() };
      expect(datasetMetadata.parse(dataset)).toEqual(dataset);
      const { history: _history, ...withoutHistory } = dataset;
      expect(datasetMetadata.safeParse(withoutHistory).success).toBe(false);
      expect(datasetMetadata.safeParse({ ...dataset, [`${random.key()}Extra`]: random.bool() }).success).toBe(false);
    });
  });
}
