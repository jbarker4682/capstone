import type { Queryable } from 'platform-shared-postgres';
import { userProfiles } from '../../schema/index.ts';
import { auditDomain, AuditQueryError } from '../audit-domain.ts';

// A malformed query is refused before any SQL, so the stand-in database fails the test if it is reached
const unreachable: Queryable = {
  query: () => Promise.reject(new Error('no SQL may run for a malformed query')),
  execute: () => Promise.reject(new Error('no SQL may run for a malformed query')),
};

const source = { tables: {}, profiles: userProfiles };

describe('auditDomain refuses a malformed query, naming the field and never the value', () => {
  it.each([
    ['an empty object', {}, 'query'],
    ['a value that is not an object', 'Jane Smith', 'query'],
    ['two selectors', { recordId: '1', traceId: '0'.repeat(32) }, 'query'],
    ['an unknown selector', { name: 'Jane Smith' }, 'query'],
    ['an empty record id', { recordId: '' }, 'recordId'],
    ['a user id that is not a uuid', { userId: 'Jane Smith' }, 'userId'],
    ['a trace id that is not 32 hex characters', { traceId: 'Jane Smith' }, 'traceId'],
  ])('%s', async (_what, query, field) => {
    const refused = auditDomain(unreachable, source, query);
    await expect(refused).rejects.toBeInstanceOf(AuditQueryError);
    await expect(refused).rejects.toMatchObject({ field });
    await expect(refused).rejects.not.toThrow(/Jane Smith/);
  });
});
