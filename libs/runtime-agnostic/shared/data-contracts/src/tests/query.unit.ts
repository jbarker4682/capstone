import { datasetQuery, filter, summaryQuery } from '../index.ts';

const query = {
  dataset: 'expenses',
  filters: [{ column: 'spentOn', op: 'range', from: '2026-10-01', to: '2026-10-31' }],
  sort: [{ column: 'amount', direction: 'desc' }],
  page: { size: 50, after: null },
};

describe('dataset queries', () => {
  it('accepts a list query and rejects unknown fields', () => {
    expect(datasetQuery.parse(query)).toEqual(query);
    expect(datasetQuery.safeParse({ ...query, limit: 10 }).success).toBe(false);
  });

  it.each([[0], [-1], [1.5]])('rejects the page size %j', (size) => {
    expect(datasetQuery.safeParse({ ...query, page: { size, after: null } }).success).toBe(false);
  });

  it('accepts each operator with its own value shape', () => {
    expect(filter.safeParse({ column: 'categoryId', op: 'eq', value: 'food' }).success).toBe(true);
    expect(filter.safeParse({ column: 'categoryId', op: 'in', values: ['food', 'health'] }).success).toBe(true);
    expect(filter.safeParse({ column: 'amount', op: 'range', from: '10.00' }).success).toBe(true);
    expect(filter.safeParse({ column: 'description', op: 'contains', value: 'lunch' }).success).toBe(true);
    expect(filter.safeParse({ column: 'categoryId', op: 'like', value: 'grocries' }).success).toBe(true);
  });

  it('rejects an empty like term', () => {
    expect(filter.safeParse({ column: 'categoryId', op: 'like', value: '' }).success).toBe(false);
  });

  it('rejects an unknown operator, an empty in list, and a range without bounds', () => {
    expect(filter.safeParse({ column: 'amount', op: 'gt', value: '10' }).success).toBe(false);
    expect(filter.safeParse({ column: 'categoryId', op: 'in', values: [] }).success).toBe(false);
    expect(filter.safeParse({ column: 'amount', op: 'range' }).success).toBe(false);
    expect(filter.safeParse({ column: 'categoryId', op: 'eq', values: ['food'] }).success).toBe(false);
  });
});

describe('summary queries', () => {
  const measures = [{ column: 'amount', fn: 'sum' }];

  it('accepts a grouped summary and a summary of totals without groupBy', () => {
    const groupBy = [{ column: 'categoryId' }, { column: 'spentOn', part: 'month' }];
    expect(summaryQuery.safeParse({ ...query, groupBy, measures }).success).toBe(true);
    expect(summaryQuery.safeParse({ ...query, measures }).success).toBe(true);
  });

  it('names group columns by key, with the part apart from the key', () => {
    expect(summaryQuery.safeParse({ ...query, groupBy: ['categoryId'], measures }).success).toBe(false);
    expect(summaryQuery.safeParse({ ...query, groupBy: [{ column: 'spentOn', part: 'week' }], measures }).success).toBe(false);
  });

  it('sorts by a group column or by a measure', () => {
    const sort = [{ measure: { column: 'amount', fn: 'sum' }, direction: 'desc' }, { column: 'categoryId', direction: 'asc' }];
    expect(summaryQuery.safeParse({ ...query, sort, measures }).success).toBe(true);
    expect(summaryQuery.safeParse({ ...query, sort: [{ measure: { column: 'amount', fn: 'median' }, direction: 'desc' }], measures }).success).toBe(false);
  });

  it('allows count and the column aggregates, nothing else', () => {
    expect(summaryQuery.safeParse({ ...query, measures: [{ column: 'id', fn: 'count' }] }).success).toBe(true);
    expect(summaryQuery.safeParse({ ...query, measures: [{ column: 'amount', fn: 'median' }] }).success).toBe(false);
  });

  it('rejects unknown fields', () => {
    expect(summaryQuery.safeParse({ ...query, measures, having: 'x' }).success).toBe(false);
  });
});
