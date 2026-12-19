import { QueryRefusedError } from 'platform-shared-iam-data';
import type { Queryable } from 'platform-shared-postgres';
import { changesSince, recordHistory } from '../../index.ts';

// Every refusal happens before SQL, so a transaction that refuses every statement proves none ran
const tx: Queryable = {
  query: () => Promise.reject(new Error('no SQL may run')),
  execute: () => Promise.reject(new Error('no SQL may run')),
};
const ref = Buffer.from('1').toString('base64url');

async function refusal(promise: Promise<unknown>): Promise<QueryRefusedError> {
  const error: unknown = await promise.then(
    () => undefined,
    (thrown: unknown) => thrown,
  );
  if (!(error instanceof QueryRefusedError)) {throw new Error('expected a QueryRefusedError');}
  return error;
}

describe('auditable view refusals', () => {
  it('names an unknown dataset', async () => {
    expect(await refusal(recordHistory(tx, { dataset: 'salaries', ref }))).toMatchObject({ reason: 'unknown-dataset' });
    expect(await refusal(changesSince(tx, { dataset: 'expense_changes', since: '2026-11-04T09:30:00-05:00' }))).toMatchObject({
      reason: 'unknown-dataset',
    });
  });

  it('refuses a malformed ref', async () => {
    expect(await refusal(recordHistory(tx, { dataset: 'expenses', ref: 'abc' }))).toMatchObject({ field: 'ref', reason: 'malformed-ref' });
  });

  it.each([['2026-11-04T09:30:00'], ['2026-11-04'], ['yesterday']])('refuses since %j, which is not a timestamp with an offset', async (since) => {
    expect(await refusal(changesSince(tx, { dataset: 'expenses', since }))).toMatchObject({ field: 'since', reason: 'malformed-query' });
  });

  it('refuses an input of the wrong shape', async () => {
    expect(await refusal(recordHistory(tx, { dataset: 'expenses', ref, extra: true }))).toMatchObject({ reason: 'malformed-query' });
  });
});
