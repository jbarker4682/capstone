import { toolResult } from '../index.ts';

const query = { dataset: 'expenses', filters: [], sort: [], page: { size: 50, after: null } };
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
  constraints: { required: true, minLength: null, maxLength: null, trim: false, minValue: null, maxValue: null, pattern: null },
};
const rows = {
  kind: 'rows',
  resultId: '7f1c2c1e-4f6e-4b1a-9c55-0a6b3f0e2d11',
  query,
  columns: [amount],
  rows: [{ ref: 'OTAwNzE5OTI1NDc0MDk5Mw', values: { amount: '0.10', categoryId: 'Food', count: 3, note: null } }],
  totalRows: 1,
  nextCursor: null,
  asOf: '2026-10-31T09:15:00.000-04:00',
};
const summary = {
  ...rows,
  kind: 'summary',
  query: {
    ...query,
    groupBy: [{ column: 'categoryId' }, { column: 'spentOn', part: 'month' }],
    measures: [
      { column: 'amount', fn: 'sum' },
      { column: 'amount', fn: 'count' },
    ],
  },
  rows: [
    {
      ref: null,
      values: { categoryId: 'Food', spentOn: '2026-10' },
      measures: [
        { column: 'amount', fn: 'sum', value: '0.30' },
        { column: 'amount', fn: 'count', value: 2 },
      ],
    },
  ],
};

describe('tool results', () => {
  it('accepts a rows result and a summary result', () => {
    expect(toolResult.parse(rows)).toEqual(rows);
    expect(toolResult.parse(summary)).toEqual(summary);
  });

  it('rejects a row value that is an object', () => {
    expect(toolResult.safeParse({ ...rows, rows: [{ ref: 'MQ', values: { amount: { value: '0.10' } } }] }).success).toBe(false);
  });

  it('gives each listed row a base64url handle and each summary row none', () => {
    expect(toolResult.safeParse({ ...rows, rows: [{ ref: null, values: {} }] }).success).toBe(false);
    expect(toolResult.safeParse({ ...rows, rows: [{ ref: 'a+b/c=', values: {} }] }).success).toBe(false);
    expect(toolResult.safeParse({ ...rows, rows: [{ values: {} }] }).success).toBe(false);
    expect(toolResult.safeParse({ ...summary, rows: [{ ref: 'MQ', values: {}, measures: [] }] }).success).toBe(false);
  });

  it('keeps a summary row measures apart from its group values', () => {
    expect(toolResult.safeParse({ ...summary, rows: [{ ref: null, values: { categoryId: 'Food' } }] }).success).toBe(false);
    expect(toolResult.safeParse({ ...summary, rows: [{ ref: null, values: {}, measures: [{ column: 'amount', fn: 'sum' }] }] }).success).toBe(false);
  });

  it('rejects a column the metadata contract does not accept, and a bad result kind', () => {
    expect(toolResult.safeParse({ ...rows, columns: [{ ...amount, role: 'key' }] }).success).toBe(false);
    expect(toolResult.safeParse({ ...rows, kind: 'chart' }).success).toBe(false);
  });

  it('pairs each kind with its own query', () => {
    expect(toolResult.safeParse({ ...rows, query: summary.query }).success).toBe(false);
  });

  it('requires an offset on asOf and a uuid result id', () => {
    expect(toolResult.safeParse({ ...rows, asOf: '2026-10-31T09:15:00' }).success).toBe(false);
    expect(toolResult.safeParse({ ...rows, resultId: 'r1' }).success).toBe(false);
  });
});
