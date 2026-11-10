import type { Queryable } from 'platform-shared-postgres';
import { addExpense, expenseValues, QueryRefusedError, softDeleteExpense, updateExpense } from '../../index.ts';
import { today } from '../expense-commands.ts';

// Every refusal happens before SQL, so a transaction that refuses every statement proves none ran
const tx: Queryable = {
  query: () => Promise.reject(new Error('no SQL may run')),
  execute: () => Promise.reject(new Error('no SQL may run')),
};
const valid = { spentOn: '2026-11-04', description: 'Team lunch', categoryId: 'Food', amount: '12.50' };
const options = { timeZone: 'America/New_York', now: new Date('2026-11-04T15:00:00Z') };
const ref = Buffer.from('1').toString('base64url');
const accepts = (change: Record<string, unknown>) => expenseValues.safeParse({ ...valid, ...change }).success;

async function refusal(promise: Promise<unknown>): Promise<QueryRefusedError> {
  const error: unknown = await promise.then(
    () => undefined,
    (thrown: unknown) => thrown,
  );
  if (!(error instanceof QueryRefusedError)) throw new Error('expected a QueryRefusedError');
  return error;
}

describe('expenseValues', () => {
  it('accepts a valid expense, keeping the description untrimmed', () => {
    expect(expenseValues.parse({ ...valid, description: ' Team lunch ' })).toEqual({ ...valid, description: ' Team lunch ' });
  });

  it('takes spentOn as an ISO date', () => {
    expect(accepts({ spentOn: '2026-13-01' })).toBe(false);
    expect(accepts({ spentOn: '2026-11-04T00:00:00Z' })).toBe(false);
  });

  it('takes a description of 1 to 200 characters after trimming', () => {
    expect(accepts({ description: '  ' })).toBe(false);
    expect(accepts({ description: ` ${'x'.repeat(200)} ` })).toBe(true);
    expect(accepts({ description: 'x'.repeat(201) })).toBe(false);
  });

  it('takes a category by its value, never its key', () => {
    expect(accepts({ categoryId: 'Transport' })).toBe(true);
    expect(accepts({ categoryId: 'food' })).toBe(false);
  });

  it.each([['0'], ['0.00'], ['-1'], ['1.234'], ['12345678901'], ['1e3']])('refuses the amount %s', (amount) => {
    expect(accepts({ amount })).toBe(false);
  });

  it.each([['0.01'], ['9999999999.99'], ['7']])('accepts the amount %s', (amount) => {
    expect(accepts({ amount })).toBe(true);
  });
});

describe('today', () => {
  it('is the date in the given time zone', () => {
    const now = new Date('2026-11-05T03:00:00Z');
    expect(today('America/New_York', now)).toBe('2026-11-04');
    expect(today('UTC', now)).toBe('2026-11-05');
  });

  it('refuses a name that is not a time zone', () => {
    expect(() => today('Mars/Olympus', new Date())).toThrow(TypeError);
  });
});

describe('command refusals', () => {
  it('refuses a date that is tomorrow in the time zone, though today in another', async () => {
    const now = new Date('2026-11-05T03:00:00Z');
    const error = await refusal(addExpense(tx, { ...valid, spentOn: '2026-11-05' }, { timeZone: 'America/New_York', now }));
    expect(error).toMatchObject({ field: 'values.spentOn', reason: 'after-today' });
    await expect(addExpense(tx, { ...valid, spentOn: '2026-11-05' }, { timeZone: 'UTC', now })).rejects.toThrow('no SQL may run');
  });

  it('names the field and rule of a bad value, never the value', async () => {
    const error = await refusal(addExpense(tx, { ...valid, categoryId: 'Secret' }, options));
    expect(error).toMatchObject({ field: 'values.categoryId', reason: 'malformed-value' });
    expect(error.allowed).toContain('Food');
    expect(error.message).not.toContain('Secret');
  });

  it('refuses a missing value as required', async () => {
    const error = await refusal(addExpense(tx, { spentOn: valid.spentOn, description: valid.description, categoryId: 'Food' }, options));
    expect(error).toMatchObject({ field: 'values.amount', reason: 'malformed-value' });
    expect(error.message).toContain('amount is required');
  });

  it.each([['id'], ['ownerUserId'], ['createdByUserId'], ['deletedAt']])('refuses a value for %s, naming the writable columns', async (key) => {
    const error = await refusal(updateExpense(tx, ref, { [key]: 'x' }, options));
    expect(error).toMatchObject({ field: `values.${key}`, reason: 'unknown-column', allowed: ['spentOn', 'description', 'categoryId', 'amount'] });
  });

  it('refuses an update with nothing to change', async () => {
    expect(await refusal(updateExpense(tx, ref, {}, options))).toMatchObject({ reason: 'no-values' });
  });

  it.each([[''], ['not base64!'], [Buffer.from('abc').toString('base64url')], [`${ref}=`]])('refuses the malformed ref %j', async (bad) => {
    expect(await refusal(updateExpense(tx, bad, { amount: '1.00' }, options))).toMatchObject({ field: 'ref', reason: 'malformed-ref' });
    expect(await refusal(softDeleteExpense(tx, bad))).toMatchObject({ field: 'ref', reason: 'malformed-ref' });
  });
});
