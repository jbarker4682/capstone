import type { DatasetQuery } from 'runtime-agnostic-shared-data-contracts';
import { cappedQuery } from '../data-tools.ts';

const query = (size: number): DatasetQuery => ({ dataset: 'expenses', filters: [], sort: [], page: { size, after: null } });

describe('cappedQuery', () => {
  it('cuts a larger page to the limit and keeps the rest of the query', () => {
    expect(cappedQuery({ ...query(500), page: { size: 500, after: 'cursor' } }, 200)).toEqual({ ...query(200), page: { size: 200, after: 'cursor' } });
  });

  it('keeps a page within the limit as it is', () => {
    expect(cappedQuery(query(20), 200)).toEqual(query(20));
  });
});
