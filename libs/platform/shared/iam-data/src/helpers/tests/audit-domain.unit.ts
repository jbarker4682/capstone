import type { Queryable } from 'platform-shared-postgres';
import { generatedNames, SEEDS } from '../../../tests/functional/support/generated-domain.ts';
import { userProfiles } from '../../schema/index.ts';
import { auditDomain, AuditQueryError } from '../audit-domain.ts';

// A malformed query is refused before any SQL, so the stand-in database fails the test if it is reached
const unreachable: Queryable = {
  query: () => Promise.reject(new Error('no SQL may run for a malformed query')),
  execute: () => Promise.reject(new Error('no SQL may run for a malformed query')),
};

const source = { tables: {}, profiles: userProfiles };

describe.each(SEEDS)('auditDomain refuses a malformed query, naming the field and never the value, seed %i', (seed) => {
  const names = generatedNames(seed);
  // A value no selector takes, so a refusal that repeats it is caught
  const value = `${names.word()} ${names.word()}`;
  const hex = (length: number) => Array.from({ length }, () => names.random.pick([...'0123456789abcdef'])).join('');

  it.each([
    ['an empty object', () => ({}), 'query'],
    ['a value that is not an object', () => value, 'query'],
    ['two selectors', () => ({ recordId: names.word(), traceId: hex(32) }), 'query'],
    ['an unknown selector', () => ({ [names.word()]: value }), 'query'],
    ['an empty record id', () => ({ recordId: '' }), 'recordId'],
    ['a user id that is not a uuid', () => ({ userId: value }), 'userId'],
    ['a trace id that is not 32 hex characters', () => ({ traceId: value }), 'traceId'],
  ])('%s', async (_what, query, field) => {
    const refused = auditDomain(unreachable, source, query());
    await expect(refused).rejects.toBeInstanceOf(AuditQueryError);
    await expect(refused).rejects.toMatchObject({ field });
    await expect(refused).rejects.not.toThrow(value);
  });
});
