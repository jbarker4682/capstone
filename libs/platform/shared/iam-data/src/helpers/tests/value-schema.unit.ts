import { column, date, domain, integer, lookup, numeric, table, text, uuid, valueSchema } from '../index.ts';

// A domain with each kind of writable column the value rules cover
const fxv = domain('fxv');
const users = table(fxv, 'users', { kind: 'system', users: true, grants: {}, columns: { id: uuid('id').primaryKey() } });
const labels = lookup(fxv, 'labels', {
  columns: { id: text('id').primaryKey(), label: text('label').notNull() },
  value: 'label',
  values: [
    { key: 'food', value: 'Food' },
    { key: 'other', value: 'Other' },
  ],
  grants: {},
});
const entries = table(fxv, 'entries', {
  kind: 'user-data',
  owner: () => users.id,
  softDelete: true,
  grants: {},
  columns: {
    id: text('id').primaryKey(),
    spentOn: date('spent_on').notNull(),
    description: column(text('description').notNull(), { rules: { minLength: 1, maxLength: 10, trim: true } }),
    labelId: text('label_id')
      .notNull()
      .references(() => labels.id),
    amount: column(numeric('amount', { precision: 6, scale: 2 }).notNull(), {
      rules: { minValue: { value: '0', exclusive: true }, maxValue: { value: '1000', exclusive: false } },
    }),
    note: column(text('note'), { rules: { oneOf: ['a', 'b'] } }),
    code: column(integer('code'), { meta: { role: 'dimension' }, rules: { minValue: { value: '1', exclusive: false } } }),
    tag: column(text('tag'), { rules: { pattern: '^[a-z]+$' } }),
  },
});

const schema = valueSchema(entries);
const valid = { spentOn: '2026-11-04', description: 'Lunch', labelId: 'Food', amount: '12.50' };
const accepts = (change: Record<string, unknown>) => schema.safeParse({ ...valid, ...change }).success;

describe('valueSchema', () => {
  it('has one field per writable column and accepts valid values as given', () => {
    expect(Object.keys(schema.shape)).toEqual(['spentOn', 'description', 'labelId', 'amount', 'note', 'code', 'tag']);
    expect(schema.parse({ ...valid, description: '  Lunch  ' })).toEqual({ ...valid, description: '  Lunch  ' });
  });

  it.each([['id'], ['ownerUserId'], ['createdAt'], ['createdByAppId'], ['deletedAt'], ['unknown']])('refuses the key %s', (key) => {
    expect(accepts({ [key]: 'x' })).toBe(false);
  });

  it('requires not-null columns and lets nullable ones be left out or null', () => {
    const withoutAmount = Object.fromEntries(Object.entries(valid).filter(([key]) => key !== 'amount'));
    expect(schema.safeParse(withoutAmount).success).toBe(false);
    expect(accepts({ note: null, code: null, tag: null })).toBe(true);
  });

  it('takes a date as an ISO calendar date', () => {
    expect(accepts({ spentOn: '2026-02-30' })).toBe(false);
    expect(accepts({ spentOn: '11/04/2026' })).toBe(false);
  });

  it('counts text length after trimming', () => {
    expect(accepts({ description: '   ' })).toBe(false);
    expect(accepts({ description: ' 1234567890 ' })).toBe(true);
    expect(accepts({ description: '12345678901' })).toBe(false);
  });

  it('takes a reference by its value, never its key', () => {
    expect(accepts({ labelId: 'Other' })).toBe(true);
    expect(accepts({ labelId: 'food' })).toBe(false);
  });

  it('takes an inline value list and a pattern', () => {
    expect(accepts({ note: 'c' })).toBe(false);
    expect(accepts({ tag: 'Abc' })).toBe(false);
  });

  it('takes a decimal within its digits and bounds, compared exactly', () => {
    expect(accepts({ amount: '0.01' })).toBe(true);
    expect(accepts({ amount: '1000.00' })).toBe(true);
    expect(accepts({ amount: '0' })).toBe(false);
    expect(accepts({ amount: '0.00' })).toBe(false);
    expect(accepts({ amount: '1000.01' })).toBe(false);
    expect(accepts({ amount: '1.234' })).toBe(false);
    expect(accepts({ amount: '-1' })).toBe(false);
    expect(accepts({ amount: 12.5 })).toBe(false);
  });

  it('takes a whole number within its bounds', () => {
    expect(accepts({ code: 1 })).toBe(true);
    expect(accepts({ code: 0 })).toBe(false);
    expect(accepts({ code: 1.5 })).toBe(false);
  });

  it('names the rule in its messages, never the value', () => {
    const result = schema.safeParse({ ...valid, description: 'a secret value!' });
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.message).join()).not.toContain('secret');
  });
});
