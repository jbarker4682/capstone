import { getTableConfig, PgDialect, type PgColumnBuilderBase, type PgTable } from 'drizzle-orm/pg-core';
import { buildersOf, columnOf, columnSpec, generatedDomain, generatedNames, SEEDS } from '../../../tests/functional/support/generated-domain.ts';
import { bigint, changesOf, column, lookup, numeric, table, text, uuid } from '../index.ts';
import { matchedColumns } from '../matched-columns.ts';
import { matchColumns, matcher, pgTrgmMatcher, REQUIRED_EXTENSIONS } from '../matcher.ts';

describe('pgTrgmMatcher', () => {
  it('is the selected matcher, and needs pg_trgm, which every migration run installs', () => {
    expect(matcher).toBe(pgTrgmMatcher);
    expect(REQUIRED_EXTENSIONS).toEqual(['pg_trgm']);
  });
});

describe.each(SEEDS)('a generated table, seed %i', (seed) => {
  const names = generatedNames(seed);
  const owner = generatedDomain(names);
  const schema = owner.domain.name;
  const label = names.column();
  const lookupName = names.table();
  const lookupColumns: Record<string, PgColumnBuilderBase> = {
    id: text('id').primaryKey(),
    [label.key]: column(text(label.name).notNull(), { rules: { maxLength: 30 }, searchable: true }),
  };
  const lookupTable = lookup(owner.domain, lookupName, { columns: lookupColumns, value: label.key, values: [{ key: names.word(), value: names.word() }], grants: {} });

  // A searchable text column, which the matcher takes; a plain text column, a reference, a uuid dimension, and a
  // measure, which it does not (ADR 0099)
  const [searchable, reference, tag] = [names.column(), names.column(), names.column()];
  const plain = columnSpec(names, { type: 'text', notNull: false, listed: false });
  const measure = columnSpec(names, { type: 'decimal', notNull: true });
  const ownedName = names.table();
  const ownedColumns: Record<string, PgColumnBuilderBase> = {
    id: bigint('id', { mode: 'bigint' }).primaryKey().generatedAlwaysAsIdentity(),
    [searchable.key]: column(text(searchable.name).notNull(), { searchable: true }),
    ...buildersOf([plain]),
    [reference.key]: text(reference.name)
      .notNull()
      .references(() => columnOf(lookupTable, 'id')),
    [tag.key]: column(uuid(tag.name), { meta: { role: 'dimension' } }),
    ...buildersOf([measure]),
  };
  const owned = table(owner.domain, ownedName, { kind: 'user-data', owner: () => owner.users.id, grants: {}, columns: ownedColumns });
  const textNames = [searchable.name];

  it("puts a GIN trigram index, named after its table and column, among the table's own indexes", () => {
    const trigram = getTableConfig(owned).indexes.filter((item) => item.config.name?.endsWith('_trgm'));
    expect(trigram.map((item) => [item.config.name, item.config.method])).toEqual(textNames.map((name) => [`${ownedName}_${name}_trgm`, 'gin']));
  });

  it('matches by the word similarity operator with the term as a parameter, its wildcards plain characters', () => {
    const term = `${names.word()}%_${names.word()}`;
    const query = new PgDialect().sqlToQuery(pgTrgmMatcher.condition(columnOf(owned, searchable.key), term));
    expect(query.sql).toContain('OPERATOR(sys.%>) $1');
    expect(query.params).toEqual([term]);
  });

  it("keeps the table's own searchable text dimensions only", () => {
    expect(matchColumns(owned).map((item) => item.name)).toEqual(textNames);
  });

  // Each defines a table with one searchable column the matcher cannot index; the refusal names the table and column.
  // Reading such a table's config throws too, since its indexes come from the same rule
  const refused = names.column();
  const refusals: [string, (name: string) => PgTable][] = [
    [
      'a measure',
      (name) =>
        table(owner.domain, name, {
          kind: 'user-data',
          owner: () => owner.users.id,
          grants: {},
          columns: {
            id: bigint('id', { mode: 'bigint' }).primaryKey().generatedAlwaysAsIdentity(),
            [refused.key]: column(numeric(refused.name, { precision: 12, scale: 2 }).notNull(), { searchable: true }),
          },
        }),
    ],
    [
      'a reference',
      (name) =>
        table(owner.domain, name, {
          kind: 'user-data',
          owner: () => owner.users.id,
          grants: {},
          columns: {
            id: bigint('id', { mode: 'bigint' }).primaryKey().generatedAlwaysAsIdentity(),
            [refused.key]: column(text(refused.name).references(() => columnOf(lookupTable, 'id')), { searchable: true }),
          },
        }),
    ],
    [
      'a primary key',
      (name) =>
        lookup(owner.domain, name, {
          columns: { [refused.key]: column(text(refused.name).primaryKey(), { searchable: true }), [label.key]: text(label.name).notNull() },
          value: label.key,
          values: [{ key: names.word(), value: names.word() }],
          grants: {},
        }),
    ],
  ];

  it.each(refusals)('refuses searchable on %s, naming the table and the column', (_kind, define) => {
    const name = names.table();
    const defined = define(name);
    expect(() => matchColumns(defined)).toThrow(`${schema}.${name}: searchable needs a text dimension that is not a reference, not ${refused.name}`);
  });

  it('chooses the columns the table indexes, so a filter and its index never differ', () => {
    const indexed = (defined: PgTable) =>
      getTableConfig(defined)
        .indexes.map((item) => item.config.name ?? '')
        .filter((name) => name.endsWith('_trgm'));
    for (const defined of [owner.users, lookupTable, owned]) {
      const { name } = getTableConfig(defined);
      expect(indexed(defined)).toEqual(matchColumns(defined).map((item) => `${name}_${item.name}_trgm`));
    }
  });

  it('lists each exported record table with its matched columns, skipping change tables and other values', () => {
    const usersName = getTableConfig(owner.users).name;
    const exported = { users: owner.users, lookupTable, owned, ownedChanges: changesOf(owned), groups: [owner.reader] };
    expect(matchedColumns(exported)).toEqual([
      { table: `${schema}.${usersName}`, columns: [] },
      { table: `${schema}.${lookupName}`, columns: [label.name] },
      { table: `${schema}.${ownedName}`, columns: textNames },
    ]);
  });
});
