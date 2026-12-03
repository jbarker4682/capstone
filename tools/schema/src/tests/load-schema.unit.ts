import { pgSchema, text, type PgTable } from 'drizzle-orm/pg-core';
import { readSchemaExports } from '../load-schema.ts';

const fx = pgSchema('fx');
const items = fx.table('items', { id: text('id').primaryKey() });
const itemChanges = fx.table('item_changes', {
  id: text('id').primaryKey(),
  itemId: text('item_id')
    .notNull()
    .references(() => items.id),
});
const requiredTables = (table: PgTable): PgTable[] => (table === items ? [itemChanges] : []);

describe('readSchemaExports', () => {
  it('refuses a table whose required table is not exported, naming both', () => {
    expect(() => readSchemaExports({ fx, items, requiredTables })).toThrow('fx.items needs fx.item_changes');
  });

  it('accepts a required table that is exported, and records it', () => {
    const schema = readSchemaExports({ fx, items, itemChanges, requiredTables });
    expect(schema.required.get('fx.items')).toEqual(['fx.item_changes']);
    expect(schema.required.get('fx.item_changes')).toEqual([]);
  });

  it('refuses a requiredTables that is not a function', () => {
    expect(() => readSchemaExports({ fx, items, requiredTables: [itemChanges] })).toThrow(TypeError);
  });

  it("reads a lookup's rows and SQL, and gives none without the exports", () => {
    const rows = [{ key: 'a', value: 'A' }];
    const schema = readSchemaExports({ fx, items, lookupRows: () => rows, lookupSql: () => 'INSERT …' });
    expect(schema.lookupRows(items)).toEqual(rows);
    expect(schema.lookupSql(items)).toBe('INSERT …');
    const bare = readSchemaExports({ fx, items });
    expect(bare.lookupRows(items)).toEqual([]);
    expect(bare.lookupSql(items)).toBe('');
  });

  it('refuses lookup exports that are not functions', () => {
    expect(() => readSchemaExports({ fx, items, lookupRows: [] })).toThrow('lookupRows must be a function');
    expect(() => readSchemaExports({ fx, items, lookupSql: 'INSERT …' })).toThrow('lookupSql must be a function');
  });

  it('refuses lookup rows that are not a list of string keys and values', () => {
    expect(() => readSchemaExports({ fx, items, lookupRows: () => 'a' }).lookupRows(items)).toThrow('did not return an array');
    expect(() => readSchemaExports({ fx, items, lookupRows: () => [{ key: 'a', value: 1 }] }).lookupRows(items)).toThrow(
      'returned a row without string key and value',
    );
  });

  it('reads helper objects per table and for the domain, and gives none without the exports', () => {
    const object = { key: { kind: 'force-rls', schema: 'fx', table: 'items' }, sql: 'ALTER TABLE "fx"."items" FORCE ROW LEVEL SECURITY;' };
    const schema = readSchemaExports({ fx, items, helperObjects: () => [object], domainHelperObjects: () => [] });
    expect(schema.helperObjects(items)).toEqual([object]);
    expect(schema.domainHelperObjects(schema.tables)).toEqual([]);
    expect(readSchemaExports({ fx, items }).helperObjects(items)).toEqual([]);
  });

  it('refuses a helper object without a key or with an unknown kind', () => {
    expect(() => readSchemaExports({ fx, items, helperObjects: () => [{ sql: '' }] }).helperObjects(items)).toThrow('key is not an object');
    expect(() => readSchemaExports({ fx, items, helperObjects: () => [{ key: { kind: 'view', schema: 'fx' }, sql: '' }] }).helperObjects(items)).toThrow(
      'unknown key kind view',
    );
    expect(() => readSchemaExports({ fx, items, domainHelperObjects: [] })).toThrow('domainHelperObjects must be a function');
  });

  it('refuses lookup SQL that is not a string', () => {
    expect(() => readSchemaExports({ fx, items, lookupSql: () => 1 }).lookupSql(items)).toThrow('lookupSql(fx.items) did not return a string');
  });

  it("passes a lookup's diff to lookupSql only for an upgrade, so the seed call keeps one argument", () => {
    const calls: unknown[][] = [];
    const lookupSql = (...args: unknown[]) => {
      calls.push(args);
      return '';
    };
    const schema = readSchemaExports({ fx, items, lookupSql });
    const diff = { added: [{ key: 'b', value: 'B' }], updated: [], removed: [] };
    schema.lookupSql(items);
    schema.lookupSql(items, diff);
    expect(calls).toEqual([[items], [items, diff]]);
  });
});
