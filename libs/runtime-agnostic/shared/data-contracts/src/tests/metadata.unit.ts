import { columnMetadata } from '../index.ts';

const amount = {
  key: 'amount',
  role: 'measure',
  type: 'decimal',
  filters: ['eq', 'in', 'range'],
  sortable: true,
  group: false,
  aggregates: ['sum', 'avg', 'min', 'max'],
  values: null,
  measure: { unit: 'currency', currency: 'USD' },
  pii: null,
  constraints: {
    required: true,
    minLength: null,
    maxLength: null,
    trim: false,
    minValue: { value: '0', exclusive: true },
    maxValue: { value: '1000000', exclusive: false },
    pattern: '^\\d{1,10}(\\.\\d{1,2})?$',
  },
};
const spentOn = {
  ...amount,
  key: 'spentOn',
  role: 'dimension',
  type: 'date',
  filters: ['eq', 'range'],
  group: ['month', 'year'],
  aggregates: [],
  measure: null,
  constraints: { ...amount.constraints, minValue: null, maxValue: null, pattern: null },
};
const description = {
  ...spentOn,
  key: 'description',
  type: 'text',
  filters: ['eq', 'in', 'contains', 'like'],
  group: true,
  pii: 'possible',
  constraints: { ...spentOn.constraints, minLength: 1, maxLength: 200, trim: true },
};
const categoryId = {
  ...spentOn,
  key: 'categoryId',
  type: 'text',
  filters: ['eq', 'in', 'contains', 'like'],
  group: true,
  values: ['Food', 'Other'],
};
const createdByUserId = { ...categoryId, key: 'createdByUserId', role: 'audit_user', group: false, values: null };
const createdAt = { ...spentOn, key: 'createdAt', role: 'audit_time', type: 'timestamp', group: false };

describe('column metadata', () => {
  it.each([[amount], [spentOn], [description], [categoryId], [createdByUserId], [createdAt]])('accepts the %#th example column', (column) => {
    expect(columnMetadata.parse(column)).toEqual(column);
  });

  it('requires every field, null when the column has none', () => {
    const withoutValues = Object.fromEntries(Object.entries(amount).filter(([key]) => key !== 'values'));
    expect(columnMetadata.safeParse(withoutValues).success).toBe(false);
    const withoutPattern = Object.fromEntries(Object.entries(amount.constraints).filter(([key]) => key !== 'pattern'));
    expect(columnMetadata.safeParse({ ...amount, constraints: withoutPattern }).success).toBe(false);
  });

  it('has no label, display, or allowed values', () => {
    expect(columnMetadata.safeParse({ ...amount, label: 'Amount' }).success).toBe(false);
    expect(columnMetadata.safeParse({ ...categoryId, display: { table: 'categories', column: 'label' } }).success).toBe(false);
    expect(columnMetadata.safeParse({ ...categoryId, constraints: { ...categoryId.constraints, allowedValues: ['Food'] } }).success).toBe(false);
  });

  it.each([['key'], ['internal']])('refuses a %s column, which is never shown', (role) => {
    expect(columnMetadata.safeParse({ ...amount, role }).success).toBe(false);
  });

  it('rejects a bad type, operator, date part, and count as a column aggregate', () => {
    expect(columnMetadata.safeParse({ ...amount, type: 'money' }).success).toBe(false);
    expect(columnMetadata.safeParse({ ...amount, filters: ['gt'] }).success).toBe(false);
    expect(columnMetadata.safeParse({ ...spentOn, group: ['week'] }).success).toBe(false);
    expect(columnMetadata.safeParse({ ...amount, aggregates: ['count'] }).success).toBe(false);
  });

  it('takes a currency as a three-letter code', () => {
    expect(columnMetadata.safeParse({ ...amount, measure: { unit: 'currency', currency: 'usd' } }).success).toBe(false);
    expect(columnMetadata.safeParse({ ...amount, measure: { unit: 'percent' } }).success).toBe(false);
  });

  it('keeps value bounds as decimal strings', () => {
    const bound = { value: 0, exclusive: true };
    expect(columnMetadata.safeParse({ ...amount, constraints: { ...amount.constraints, minValue: bound } }).success).toBe(false);
    expect(columnMetadata.safeParse({ ...amount, constraints: { ...amount.constraints, maxValue: bound } }).success).toBe(false);
  });

  it('takes a whole-number minimum length and trim as a flag', () => {
    expect(columnMetadata.safeParse({ ...description, constraints: { ...description.constraints, minLength: 1.5 } }).success).toBe(false);
    expect(columnMetadata.safeParse({ ...description, constraints: { ...description.constraints, trim: null } }).success).toBe(false);
  });
});
