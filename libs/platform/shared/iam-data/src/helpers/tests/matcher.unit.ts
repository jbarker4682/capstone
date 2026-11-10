import { getTableConfig, PgDialect, type PgTable } from 'drizzle-orm/pg-core';
import { bigint, changesOf, column, domain, lookup, numeric, table, text, uuid } from '../index.ts';
import { matchedColumns } from '../matched-columns.ts';
import { matchColumns, matcher, pgTrgmMatcher, REQUIRED_EXTENSIONS } from '../matcher.ts';

const fxt = domain('fxt');
const users = table(fxt, 'users', { kind: 'system', users: true, grants: {}, columns: { id: uuid('id').primaryKey() } });
const labels = lookup(fxt, 'labels', {
  columns: { id: text('id').primaryKey(), label: column(text('label').notNull(), { rules: { maxLength: 30 } }) },
  value: 'label',
  values: [{ key: 'food', value: 'Food' }],
  grants: {},
});
const entries = table(fxt, 'entries', {
  kind: 'user-data',
  owner: () => users.id,
  grants: {},
  columns: {
    id: bigint('id', { mode: 'bigint' }).primaryKey().generatedAlwaysAsIdentity(),
    description: text('description').notNull(),
    note: text('note'),
    labelId: text('label_id')
      .notNull()
      .references(() => labels.id),
    tag: column(uuid('tag'), { meta: { role: 'dimension' } }),
    amount: numeric('amount', { precision: 12, scale: 2 }).notNull(),
  },
});

describe('pgTrgmMatcher', () => {
  it('is the selected matcher', () => {
    expect(matcher).toBe(pgTrgmMatcher);
  });

  it('needs pg_trgm, which every migration run installs', () => {
    expect(REQUIRED_EXTENSIONS).toEqual(['pg_trgm']);
  });

  it("puts a GIN trigram index, named after its table and column, among the table's own indexes", () => {
    const trigram = getTableConfig(entries).indexes.filter((item) => item.config.name?.endsWith('_trgm'));
    expect(trigram.map((item) => [item.config.name, item.config.method])).toEqual([
      ['entries_description_trgm', 'gin'],
      ['entries_note_trgm', 'gin'],
    ]);
  });

  it('matches by the similarity operator with the term as a parameter', () => {
    const query = new PgDialect().sqlToQuery(pgTrgmMatcher.condition(entries.description, '50%_off'));
    expect(query.sql).toContain('OPERATOR(sys.%) $1');
    expect(query.params).toEqual(['50%_off']);
  });
});

describe('matchColumns', () => {
  it("keeps the table's own text dimensions only", () => {
    expect(matchColumns(entries).map((item) => item.name)).toEqual(['description', 'note']);
  });

  it('chooses the columns the table indexes, so a filter and its index never differ', () => {
    const indexed = (defined: PgTable) =>
      getTableConfig(defined)
        .indexes.map((item) => item.config.name ?? '')
        .filter((name) => name.endsWith('_trgm'));
    for (const defined of [users, labels, entries]) {
      const { name } = getTableConfig(defined);
      expect(indexed(defined)).toEqual(matchColumns(defined).map((item) => `${name}_${item.name}_trgm`));
    }
  });
});

describe('matchedColumns', () => {
  it('lists each exported record table with its matched columns, skipping change tables and other values', () => {
    const exported = { users, labels, entries, entryChanges: changesOf(entries), fxtGroups: ['fxt_reader'] };
    expect(matchedColumns(exported)).toEqual([
      { table: 'fxt.users', columns: [] },
      { table: 'fxt.labels', columns: ['label'] },
      { table: 'fxt.entries', columns: ['description', 'note'] },
    ]);
  });
});
