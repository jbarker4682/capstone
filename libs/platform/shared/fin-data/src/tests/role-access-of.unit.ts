import { is } from 'drizzle-orm';
import { PgTable } from 'drizzle-orm/pg-core';
import { ROLE_KEY_RULE, roles } from 'platform-shared-iam-data';
import { helperObjects, isChangeTable, lookupRows, type HelperKey } from 'platform-shared-iam-data/schema';
import { baseOfGroup } from 'platform-shared-postgres';
import { randomSource } from 'tools-test-isolated/generate';
import { finDomain, ROLE_KEYS, roleAccessOf } from '../index.ts';
import * as schema from '../schema/index.ts';

// Every expectation is derived from fin's access declaration (finDomain.access) and the tables' declared grants, so no
// role or group is restated here
const exported: Record<string, unknown> = schema;
const recordTables = Object.values(exported).filter((value): value is PgTable => is(value, PgTable) && !isChangeTable(value));
const grantKeys: readonly HelperKey[] = recordTables.flatMap((table) => helperObjects(table).map(({ key }) => key));

const tableSelect = (group: string, table: PgTable) =>
  helperObjects(table).some(({ key }) => key.kind === 'table-grant' && key.role === group && key.privilege === 'select');
const writesAny = (group: string) =>
  grantKeys.some((key) => key.kind === 'column-grant' && key.role === group && (key.privilege === 'insert' || key.privilege === 'update'));

describe('fin role access (ADR 0090)', () => {
  it('declares access for at least one role', () => {
    expect(ROLE_KEYS.length).toBeGreaterThan(0);
    expect(ROLE_KEYS).toEqual([...finDomain.access.keys()]);
  });

  it.each(ROLE_KEYS)('%s is a row of iam.roles and fits the role key rule', (key) => {
    expect(lookupRows(roles).map((row) => row.key)).toContain(key);
    expect(key).toMatch(new RegExp(ROLE_KEY_RULE));
  });

  it.each(ROLE_KEYS)("%s resolves to its declared read group, that group's login base, and whether it writes", (key) => {
    const declared = finDomain.access.get(key);
    expect(declared).toBeDefined();
    if (declared === undefined) {return;}
    expect(roleAccessOf(key)).toEqual({ readGroup: declared.read, readLogin: baseOfGroup(declared.read), writes: declared.write !== undefined });
  });

  it('resolves no access for a word that is not a declared role', () => {
    const random = randomSource(1);
    const words = Array.from({ length: 20 }, () => random.word(3, 8)).filter((word) => !finDomain.access.has(word));
    expect(words.length).toBeGreaterThan(0);
    for (const word of words) {expect(roleAccessOf(word)).toBeUndefined();}
  });

  it.each(ROLE_KEYS)("%s's read group is granted select on every fin record table", (key) => {
    const group = roleAccessOf(key)?.readGroup ?? '';
    for (const table of recordTables) {expect(tableSelect(group, table)).toBe(true);}
  });

  it.each(ROLE_KEYS)("%s's write group, if any, is one of fin's write groups; without one, its read group writes nothing", (key) => {
    const declared = finDomain.access.get(key);
    if (declared?.write === undefined) {
      expect(writesAny(declared?.read ?? '')).toBe(false);
      return;
    }
    expect(finDomain.writeGroups).toContain(declared.write);
  });
});
