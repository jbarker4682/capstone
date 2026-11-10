import { compareDecimal, numericPattern, ruleCheck } from '../rules.ts';

describe('ruleCheck', () => {
  it('turns each rule into one clause of the column check', () => {
    expect(ruleCheck('description', { minLength: 1, maxLength: 200, trim: true })).toBe(
      'char_length(btrim("description")) BETWEEN 1 AND 200',
    );
    expect(ruleCheck('code', { maxLength: 8 })).toBe('char_length("code") <= 8');
    expect(ruleCheck('amount', { minValue: { value: '0', exclusive: true } })).toBe('"amount" > 0');
    expect(ruleCheck('amount', { minValue: { value: '-5.5', exclusive: false } })).toBe('"amount" >= -5.5');
    expect(ruleCheck('amount', { maxValue: { value: '100', exclusive: true } })).toBe('"amount" < 100');
    expect(ruleCheck('amount', { minValue: { value: '0', exclusive: false }, maxValue: { value: '9.99', exclusive: false } })).toBe(
      '"amount" >= 0 AND "amount" <= 9.99',
    );
    expect(ruleCheck('code', { pattern: "^[a-z]+'$" })).toBe(`"code" ~ '^[a-z]+''$'`);
    expect(ruleCheck('kind', { oneOf: ['person', 'system'] })).toBe(`"kind" IN ('person', 'system')`);
    expect(ruleCheck('code', { minLength: 2, pattern: '^x' })).toBe(`char_length("code") >= 2 AND "code" ~ '^x'`);
  });

  it('gives no check without rules', () => {
    expect(ruleCheck('id', undefined)).toBeUndefined();
    expect(ruleCheck('id', {})).toBeUndefined();
  });

  it('refuses a bound that is not a decimal, a fractional length, and an empty oneOf', () => {
    expect(() => ruleCheck('amount', { minValue: { value: '0; DROP TABLE x', exclusive: true } })).toThrow(TypeError);
    expect(() => ruleCheck('amount', { maxValue: { value: '1e3', exclusive: true } })).toThrow(TypeError);
    expect(() => ruleCheck('code', { maxLength: 1.5 })).toThrow(TypeError);
    expect(() => ruleCheck('kind', { oneOf: [] })).toThrow(TypeError);
  });
});

describe('numericPattern', () => {
  it('follows precision and scale, signed only when the minimum allows negatives', () => {
    expect(numericPattern(12, 2, { minValue: { value: '0', exclusive: true } })).toBe('^\\d{1,10}(\\.\\d{1,2})?$');
    expect(numericPattern(12, 2, undefined)).toBe('^-?\\d{1,10}(\\.\\d{1,2})?$');
    expect(numericPattern(5, 0, { minValue: { value: '-3', exclusive: false } })).toBe('^-?\\d{1,5}$');
  });
});

describe('compareDecimal', () => {
  it.each([
    ['0.10', '0.1', 0],
    ['0', '0.00', 0],
    ['-0', '0', 0],
    ['007', '7', 0],
    ['0.01', '0', 1],
    ['0.09', '0.1', -1],
    ['10', '9.99', 1],
    ['-1', '0', -1],
    ['-1.5', '-1.25', -1],
    ['-2', '-10', 1],
    ['9999999999.99', '10000000000', -1],
  ])('compares %s with %s as %d', (a, b, expected) => {
    expect(compareDecimal(a, b)).toBe(expected);
  });

  it('refuses a value that is not a decimal string', () => {
    expect(() => compareDecimal('1e3', '0')).toThrow(TypeError);
  });
});
