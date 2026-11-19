import { QueryRefusedError } from 'platform-shared-iam-data';
import { decodeCursor, encodeCursor, queryHash } from '../paging.ts';

describe('cursors', () => {
  const hash = queryHash('rows', { dataset: 'expenses', filters: [], sort: [] });

  it('round-trip the last row values, nulls and large keys kept as text', () => {
    const values = ['2026-11-04', null, '9007199254740993'];
    expect(decodeCursor('expenses', encodeCursor(hash, values), hash, 3)).toEqual(values);
  });

  it('change with the query, so a cursor binds to the query that issued it', () => {
    expect(queryHash('rows', { dataset: 'expenses', filters: [], sort: [{ column: 'amount', direction: 'asc' }] })).not.toBe(hash);
    expect(queryHash('summary', { dataset: 'expenses', filters: [], sort: [] })).not.toBe(hash);
  });

  it.each([
    ['another query', encodeCursor(queryHash('rows', { other: true }), ['a', 'b'])],
    ['the wrong number of values', encodeCursor(hash, ['a'])],
    ['garbled text', '%%%'],
    ['valid base64url that is not a cursor', Buffer.from('{"x":1}').toString('base64url')],
  ])('refuse %s', (_case, cursor) => {
    expect(() => decodeCursor('expenses', cursor, hash, 2)).toThrow(QueryRefusedError);
  });
});
