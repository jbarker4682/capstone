import type { PgColumnBuilderBase } from 'drizzle-orm/pg-core';
import { groupName, roleBase } from 'platform-shared-postgres';
import { generatedDomain, generatedNames, SEEDS } from '../../../tests/functional/support/generated-domain.ts';
import { domain, lookup, text, type LookupRow, type RoleAccess } from '../index.ts';

describe.each(SEEDS)('domain access, seed %i', (seed) => {
  const names = generatedNames(seed);
  const { random } = names;
  const owner = generatedDomain(names);
  const label = names.column();
  const columns: Record<string, PgColumnBuilderBase> = { id: text('id').primaryKey(), [label.key]: text(label.name).notNull() };
  // A generated roles lookup with a key type narrower than string, as literal keys give: any lookup's keys can be the
  // roles a domain gives access (ADR 0090)
  type Key = `${string}_key`;
  const keyOf = (index: number): Key => `${names.word()}${index}_key`;
  const firstKey = keyOf(0);
  const rows: LookupRow<Key>[] = [firstKey, ...Array.from({ length: random.int(1, 3) }, (_, index) => keyOf(index + 1))].map((key) => ({
    key,
    value: `${names.word()}_${key}`,
  }));
  const roles = lookup(owner.domain, names.table(), { columns, value: label.key, values: rows, grants: {} });

  const name = names.domain();
  const [reader, writer] = [groupName(roleBase(name, 'reader')), groupName(roleBase(name, 'writer'))];
  // Every key but the first gets access: a read group and, half the time, a write group; the first gets none
  const declared: [Key, RoleAccess][] = rows.slice(1).map((row) => [row.key, random.bool() ? { read: reader, write: writer } : { read: reader }]);
  const defined = domain(name, { dependsOn: [owner.domain.name], access: { roles, by: Object.fromEntries(declared) } });

  it("holds each declared role's read and write groups, and nothing else", () => {
    expect(defined.access).toEqual(new Map(declared));
    expect(defined.access.has(firstKey)).toBe(false);
  });

  it('has no access without the option', () => {
    expect(domain(names.domain()).access).toEqual(new Map());
  });

  it('refuses a read or write group that breaks the group name rule when the domain is defined', () => {
    const bad = `${names.word()}-${names.word()}`;
    expect(() => domain(names.domain(), { access: { roles, by: { [firstKey]: { read: bad } } } })).toThrow(TypeError);
    expect(() => domain(names.domain(), { access: { roles, by: { [firstKey]: { read: reader, write: bad } } } })).toThrow(TypeError);
  });

  it('refuses a role key with no row at typecheck', () => {
    // Never called: the assertion is that this does not compile (typecheck-unit)
    const unknownRole = () =>
      domain(names.domain(), {
        access: {
          roles,
          by: {
            // @ts-expect-error a role key in `by` must be a key of the roles lookup
            other: { read: reader },
          },
        },
      });
    expect(typeof unknownRole).toBe('function');
  });
});
