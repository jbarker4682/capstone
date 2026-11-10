import { getTableConfig } from 'drizzle-orm/pg-core';
import { changesOf, domain, lookup, lookupRows, lookupSql, table, text, uuid } from '../index.ts';

const fxt = domain('fxt');
table(fxt, 'users', { kind: 'system', users: true, grants: {}, columns: { id: uuid('id').primaryKey() } });

const values = [
  { key: 'food', value: 'Food' },
  { key: 'other', value: "Other's" },
];
const kinds = lookup(fxt, 'kinds', {
  columns: { id: text('id').primaryKey(), label: text('label').notNull() },
  value: 'label',
  values,
  grants: { fxt_reader: ['select'] },
});

describe('lookup', () => {
  it('is a soft-delete table with a unique value column', () => {
    const { columns, uniqueConstraints } = getTableConfig(kinds);
    expect(columns.some((item) => item.name === 'deleted_at')).toBe(true);
    expect(uniqueConstraints.map((item) => [item.name, item.columns.map((column) => column.name)])).toEqual([['kinds_label_key', ['label']]]);
  });

  it('writes its declared rows as one INSERT, values quoted', () => {
    expect(lookupSql(kinds)).toBe(`INSERT INTO "fxt"."kinds" ("id", "label") VALUES ('food', 'Food'), ('other', 'Other''s');\n`);
  });

  it('refuses no values, an empty value, and a key or value declared twice', () => {
    const define = (rows: typeof values) =>
      lookup(fxt, 'sorts', { columns: { id: text('id').primaryKey(), label: text('label') }, value: 'label', values: rows, grants: {} });
    expect(() => define([])).toThrow(TypeError);
    expect(() => define([{ key: 'a', value: '' }])).toThrow(TypeError);
    expect(() => define([{ key: 'a', value: 'A' }, { key: 'a', value: 'B' }])).toThrow(TypeError);
    expect(() => define([{ key: 'a', value: 'A' }, { key: 'b', value: 'A' }])).toThrow(TypeError);
  });

  it('lists its declared rows', () => {
    expect(lookupRows(kinds)).toEqual(values);
  });

  it('has no rows or SQL for a table that is not a lookup', () => {
    const notes = table(fxt, 'notes', { kind: 'system', grants: {}, columns: { id: text('id').primaryKey() } });
    expect(lookupRows(notes)).toEqual([]);
    expect(lookupSql(notes)).toBe('');
  });

  it('has no rows or SQL for a change table, which tools-schema asks about too', () => {
    const changes = changesOf(kinds);
    expect(lookupRows(changes)).toEqual([]);
    expect(lookupSql(changes)).toBe('');
  });

  it('names the value column by one of its column keys', () => {
    // Never called: the assertion is that this does not compile (typecheck-unit)
    const wrongValue = () =>
      // @ts-expect-error value is a key of columns
      lookup(fxt, 'sorts', { columns: { id: text('id').primaryKey() }, value: 'label', values, grants: {} });
    expect(typeof wrongValue).toBe('function');
  });
});
