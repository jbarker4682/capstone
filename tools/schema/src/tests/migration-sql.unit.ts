import { pgSchema, text } from 'drizzle-orm/pg-core';
import { migrationSql } from '../index.ts';

const fx = pgSchema('fx');
const items = fx.table('items', { id: text('id').primaryKey() });
const grant = { key: { kind: 'table-grant', schema: 'fx', table: 'items', role: 'fx_reader', privilege: 'select' }, sql: 'GRANT SELECT ON "fx"."items" TO "fx_reader";' };
const fn = { key: { kind: 'function', schema: 'fx', name: 'items_set_identity' }, sql: 'CREATE OR REPLACE FUNCTION "fx"."items_set_identity"() -- body' };
const usage = { key: { kind: 'schema-usage', schema: 'fx', role: 'fx_reader' }, sql: 'GRANT USAGE ON SCHEMA "fx" TO "fx_reader";' };

describe('migrationSql', () => {
  it("holds the schema, its tables, and every helper object after them, as sync's first migration", async () => {
    const sql = await migrationSql({ fx, items, helperObjects: () => [grant, fn], domainHelperObjects: () => [usage] });
    expect(sql).toContain('CREATE SCHEMA "fx";');
    expect(sql).toContain('CREATE TABLE "fx"."items"');
    // Functions first, then the grants, the domain's usage among them
    expect(sql).toContain(`-- Helper objects, added by tools-schema (schema sync)\n${fn.sql}\n${grant.sql}\n${usage.sql}\n`);
    expect(sql.indexOf('CREATE TABLE')).toBeLessThan(sql.indexOf('GRANT'));
  });

  it('adds no helper block without helper objects', async () => {
    expect(await migrationSql({ fx, items })).not.toContain('Helper objects');
  });

  it("puts a lookup's rows after the helper objects", async () => {
    const sql = await migrationSql({
      fx,
      items,
      helperObjects: () => [grant],
      lookupSql: () => `INSERT INTO "fx"."items" ("id") VALUES ('a');`,
    });
    expect(sql).toContain(`-- Lookup rows for fx.items, added by tools-schema (schema sync)\nINSERT INTO "fx"."items" ("id") VALUES ('a');`);
    expect(sql.indexOf('-- Helper objects')).toBeLessThan(sql.indexOf('-- Lookup rows'));
  });

  it('adds no lookup block without lookupSql', async () => {
    expect(await migrationSql({ fx, items })).not.toContain('Lookup rows');
  });
});
