import { generatedNames, SEEDS } from '../../../tests/functional/support/generated-domain.ts';
import { numericPattern, ruleCheck } from '../rules.ts';

describe.each(SEEDS)('ruleCheck, seed %i', (seed) => {
  const names = generatedNames(seed);
  const { random } = names;
  const column = names.column().name;
  const quoted = `"${column}"`;
  const bound = () => ({ value: random.decimal({ min: -100, max: 100 }), exclusive: random.bool() });

  it('turns each rule into one clause of the column check', () => {
    const [minLength, maxLength] = [random.int(0, 5), random.int(6, 300)];
    expect(ruleCheck(column, { minLength, maxLength, trim: true })).toBe(`char_length(btrim(${quoted})) BETWEEN ${minLength} AND ${maxLength}`);
    expect(ruleCheck(column, { maxLength })).toBe(`char_length(${quoted}) <= ${maxLength}`);
    expect(ruleCheck(column, { minLength, trim: true })).toBe(`char_length(btrim(${quoted})) >= ${minLength}`);
    const [low, high] = [bound(), bound()];
    expect(ruleCheck(column, { minValue: low })).toBe(`${quoted} ${low.exclusive ? '>' : '>='} ${low.value}`);
    expect(ruleCheck(column, { maxValue: high })).toBe(`${quoted} ${high.exclusive ? '<' : '<='} ${high.value}`);
    expect(ruleCheck(column, { minValue: low, maxValue: high })).toBe(
      `${quoted} ${low.exclusive ? '>' : '>='} ${low.value} AND ${quoted} ${high.exclusive ? '<' : '<='} ${high.value}`,
    );
    // A quote in a pattern or a listed value is doubled, since DDL takes no parameters
    const word = names.word();
    expect(ruleCheck(column, { pattern: `^${word}'$` })).toBe(`${quoted} ~ '^${word}''$'`);
    const listed = [names.word(), `${names.word()}'${names.word()}`];
    expect(ruleCheck(column, { oneOf: listed })).toBe(`${quoted} IN (${listed.map((value) => `'${value.replaceAll("'", "''")}'`).join(', ')})`);
    expect(ruleCheck(column, { minLength, pattern: `^${word}` })).toBe(`char_length(${quoted}) >= ${minLength} AND ${quoted} ~ '^${word}'`);
  });

  it('gives no check without rules, or with trim alone', () => {
    expect(ruleCheck(column, undefined)).toBeUndefined();
    expect(ruleCheck(column, {})).toBeUndefined();
    expect(ruleCheck(column, { trim: true })).toBeUndefined();
  });

  it('refuses a bound that is not a decimal, a fractional length, and an empty oneOf', () => {
    expect(() => ruleCheck(column, { minValue: { value: `${random.int(0, 9)}; ${names.word()}`, exclusive: true } })).toThrow(TypeError);
    expect(() => ruleCheck(column, { maxValue: { value: `${random.int(1, 9)}e${random.int(1, 9)}`, exclusive: true } })).toThrow(TypeError);
    expect(() => ruleCheck(column, { maxLength: random.int(1, 9) + 0.5 })).toThrow(TypeError);
    expect(() => ruleCheck(column, { oneOf: [] })).toThrow(TypeError);
  });
});

describe.each(SEEDS)('numericPattern, seed %i', (seed) => {
  const { random } = generatedNames(seed);
  const precision = random.int(4, 14);
  const scale = random.int(0, Math.min(4, precision - 1));
  const whole = precision - scale;
  const digits = (count: number) => Array.from({ length: count }, () => random.int(0, 9)).join('');
  const matches = (pattern: string, value: string) => new RegExp(pattern).test(value);

  it('takes up to the whole and fraction digits of the column, and no more', () => {
    const pattern = numericPattern(precision, scale, undefined);
    expect(matches(pattern, digits(whole))).toBe(true);
    expect(matches(pattern, digits(whole + 1))).toBe(false);
    if (scale > 0) {
      expect(matches(pattern, `${digits(whole)}.${digits(scale)}`)).toBe(true);
      expect(matches(pattern, `${digits(1)}.${digits(scale + 1)}`)).toBe(false);
    } else {
      expect(matches(pattern, `${digits(1)}.${digits(1)}`)).toBe(false);
    }
  });

  it('takes a sign only when the minimum allows negatives', () => {
    const negative = `-${digits(1)}`;
    expect(matches(numericPattern(precision, scale, undefined), negative)).toBe(true);
    expect(matches(numericPattern(precision, scale, { minValue: { value: `-${random.int(1, 9)}`, exclusive: false } }), negative)).toBe(true);
    expect(matches(numericPattern(precision, scale, { minValue: { value: String(random.int(0, 9)), exclusive: random.bool() } }), negative)).toBe(false);
  });
});
