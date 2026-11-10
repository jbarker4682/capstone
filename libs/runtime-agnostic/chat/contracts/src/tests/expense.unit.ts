import { addExpenseValues, expenseCategory } from '../index.ts';

const values = { spentOn: '2026-10-27', description: 'Lunch', category: 'food', amount: '12.50' };
const accepts = (change: Record<string, unknown>) => addExpenseValues.safeParse({ ...values, ...change }).success;

describe('add-expense values', () => {
  it('accepts valid values', () => {
    expect(addExpenseValues.parse(values)).toEqual(values);
  });

  it('offers the seven categories', () => {
    expect(expenseCategory.options).toEqual(['food', 'transport', 'housing', 'utilities', 'entertainment', 'health', 'other']);
    expect(accepts({ category: 'travel' })).toBe(false);
  });

  it.each([['2026-02-30'], ['27/10/2026'], ['']])('rejects the date %j', (spentOn) => {
    expect(accepts({ spentOn })).toBe(false);
  });

  it('counts description length after trimming', () => {
    expect(accepts({ description: `  ${'x'.repeat(200)}  ` })).toBe(true);
    expect(accepts({ description: 'x'.repeat(201) })).toBe(false);
    expect(accepts({ description: '   ' })).toBe(false);
  });

  it.each([['1'], ['0.01'], ['9999999999.99'], ['12.5']])('accepts the amount %s', (amount) => {
    expect(accepts({ amount })).toBe(true);
  });

  it.each([['0'], ['0.00'], ['12.345'], ['-1'], ['1e3'], ['12345678901'], [''], ['12.']])('rejects the amount %j', (amount) => {
    expect(accepts({ amount })).toBe(false);
  });

  it('rejects unknown fields', () => {
    expect(accepts({ note: 'x' })).toBe(false);
  });
});
