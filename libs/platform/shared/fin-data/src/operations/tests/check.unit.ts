import { PgDialect } from 'drizzle-orm/pg-core';
import { QueryRefusedError } from 'platform-shared-iam-data';
import type { Queryable } from 'platform-shared-postgres';
import { datePart } from 'runtime-agnostic-shared-data-contracts';
import { listDataset, summarizeDataset } from '../../index.ts';
import { datasetPlan } from '../datasets.ts';
import { whereClause } from '../filters.ts';

// Every refusal happens before SQL, so a transaction that refuses every statement proves none ran
const tx: Queryable = {
  query: () => Promise.reject(new Error('no SQL may run')),
  execute: () => Promise.reject(new Error('no SQL may run')),
};
const base = { dataset: 'expenses', filters: [], sort: [], page: { size: 50, after: null } };
const summary = { ...base, measures: [{ column: 'amount', fn: 'sum' }] };

async function refusal(promise: Promise<unknown>): Promise<QueryRefusedError> {
  const error: unknown = await promise.then(
    () => undefined,
    (thrown: unknown) => thrown,
  );
  if (!(error instanceof QueryRefusedError)) {throw new Error('expected a QueryRefusedError');}
  return error;
}

describe('listDataset refusals', () => {
  it('names an unknown dataset and the datasets there are', async () => {
    const error = await refusal(listDataset(tx, { ...base, dataset: 'salaries' }));
    expect(error).toMatchObject({ reason: 'unknown-dataset', allowed: ['expenses'] });
  });

  it('refuses a query of the wrong shape, naming the field', async () => {
    expect(await refusal(listDataset(tx, { ...base, page: { size: 'ten', after: null } }))).toMatchObject({
      reason: 'malformed-query',
      field: 'page.size',
    });
  });

  it.each(['ownerUserId', 'createdByAppId', 'deletedAt', 'deletedByUserId', 'id', 'nope'])('treats %s as a column the dataset does not have', async (column) => {
    const error = await refusal(listDataset(tx, { ...base, sort: [{ column, direction: 'asc' }] }));
    expect(error).toMatchObject({ reason: 'unknown-column', field: 'sort[0]' });
    expect(error.allowed).toContain('amount');
    expect(error.allowed).not.toContain(column);
  });

  // The model filtered on deletedAt in a live eval; a well-formed filter would have ANDed with the built-in
  // deleted_at IS NULL and matched nothing (#326)
  it.each(['deletedAt', 'deletedByUserId'])('refuses a filter on the soft-delete column %s before any SQL', async (column) => {
    const error = await refusal(listDataset(tx, { ...base, filters: [{ column, op: 'eq', value: '2026-10-14' }] }));
    expect(error).toMatchObject({ reason: 'unknown-column', field: 'filters[0]' });
    expect(error.allowed).not.toContain(column);
  });

  it('names the operators a column allows', async () => {
    const error = await refusal(listDataset(tx, { ...base, filters: [{ column: 'description', op: 'range', from: 'a' }] }));
    expect(error).toMatchObject({ reason: 'operator-not-allowed', field: 'filters[0]', allowed: ['eq', 'in', 'contains', 'like'] });
    expect(error.message).toBe('expenses: description can\'t be filtered with "range"; allowed: eq, in, contains, like');
  });

  it.each([
    ['spentOn', 'lunch with Jane Smith'],
    ['spentOn', '2026-02-30'],
    ['amount', 'twelve dollars'],
    ['createdAt', '2025-01-15'],
  ])('refuses a malformed %s value without repeating it', async (column, value) => {
    const error = await refusal(listDataset(tx, { ...base, filters: [{ column, op: 'eq', value }] }));
    expect(error).toMatchObject({ reason: 'malformed-value', field: 'filters[0]' });
    expect(error.message).not.toContain(value);
  });

  it('refuses an exclusive range bound without that bound, before any SQL', async () => {
    const filters = [{ column: 'spentOn', op: 'range', to: '2026-10-07', fromExclusive: true }];
    expect(await refusal(listDataset(tx, { ...base, filters }))).toMatchObject({ reason: 'malformed-query', field: 'filters.0' });
  });

  it('refuses a page size of 0 as malformed and one over the cap as too large', async () => {
    expect(await refusal(listDataset(tx, { ...base, page: { size: 0, after: null } }))).toMatchObject({
      reason: 'malformed-query',
      field: 'page.size',
    });
    expect(await refusal(listDataset(tx, { ...base, page: { size: 201, after: null } }))).toMatchObject({ reason: 'page-size' });
  });

  it('lets the caller lower the page cap', async () => {
    const error = await refusal(listDataset(tx, { ...base, page: { size: 20, after: null } }, { maxPageSize: 10 }));
    expect(error.message).toBe('expenses: page.size must be between 1 and 10');
  });

  it('refuses a cursor from somewhere else', async () => {
    expect(await refusal(listDataset(tx, { ...base, page: { size: 5, after: 'bm90LWEtY3Vyc29y' } }))).toMatchObject({
      reason: 'cursor',
      field: 'page.after',
    });
  });
});

describe('summarizeDataset refusals', () => {
  it.each<[object, string, readonly string[] | undefined]>([
    [{ groupBy: [{ column: 'spentOn' }] }, 'part-required', [...datePart.options]],
    [{ groupBy: [{ column: 'categoryId', part: 'month' }] }, 'part-not-allowed', undefined],
    [{ groupBy: [{ column: 'amount' }] }, 'not-groupable', undefined],
    [{ groupBy: [{ column: 'categoryId' }, { column: 'categoryId' }] }, 'duplicate', undefined],
    [{ measures: [{ column: 'description', fn: 'sum' }] }, 'aggregate-not-allowed', ['count']],
    [{ sort: [{ measure: { column: 'amount', fn: 'avg' }, direction: 'desc' }] }, 'unknown-measure', undefined],
    [{ sort: [{ column: 'categoryId', direction: 'asc' }] }, 'unknown-column', []],
  ])('refuses %j with %s', async (change, reason, allowed) => {
    const error = await refusal(summarizeDataset(tx, { ...summary, ...change }));
    expect(error.reason).toBe(reason);
    if (allowed !== undefined) {expect(error.allowed).toEqual(allowed);}
  });

  it('refuses a group key written as text', async () => {
    expect(await refusal(summarizeDataset(tx, { ...summary, groupBy: ['spentOn:month'] }))).toMatchObject({ reason: 'malformed-query' });
  });
});

describe('contains', () => {
  it('matches the caller backslash, percent, and underscore literally', () => {
    const plan = datasetPlan('expenses');
    if (plan === undefined) {throw new Error('no expenses plan');}
    const where = whereClause(plan, [{ column: 'description', op: 'contains', value: '50%_off\\now' }]);
    if (where === undefined) {throw new Error('no condition');}
    const query = new PgDialect().sqlToQuery(where);
    expect(query.sql).toContain(`ILIKE $1 ESCAPE '\\'`);
    expect(query.params).toEqual(['%50\\%\\_off\\\\now%']);
  });
});
