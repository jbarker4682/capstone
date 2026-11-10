import { getTableConfig, type PgTable } from 'drizzle-orm/pg-core';
import { bigint, changesOf, column, domain, domainHelperObjects, helperObjects, numeric, table, text, uuid } from '../index.ts';

const fxt = domain('fxt');
const users = table(fxt, 'users', { kind: 'system', users: true, grants: {}, columns: { id: uuid('id').primaryKey() } });
const items = table(fxt, 'items', {
  kind: 'system',
  softDelete: true,
  grants: {
    fxt_reader: [{ select: ['id', 'deletedAt'] }],
    fxt_writer: ['select', 'insert', 'soft-delete'],
  },
  columns: {
    id: bigint('id', { mode: 'bigint' }).primaryKey().generatedAlwaysAsIdentity(),
    label: column(text('label').notNull(), { rules: { maxLength: 20 } }),
    note: text('note'),
  },
});
const settings = table(fxt, 'settings', { kind: 'system', grants: {}, columns: { id: text('id').primaryKey() } });
const entries = table(fxt, 'entries', {
  kind: 'user-data',
  owner: () => users.id,
  grants: { fxt_writer: ['select', 'insert', 'update'] },
  columns: {
    id: bigint('id', { mode: 'bigint' }).primaryKey().generatedAlwaysAsIdentity(),
    amount: numeric('amount', { precision: 12, scale: 2 }).notNull(),
  },
});

const sqlOf = (defined: PgTable) =>
  helperObjects(defined)
    .map((object) => object.sql)
    .join('\n');
const grantsOf = (defined: PgTable) => helperObjects(defined).filter((object) => object.key.kind.endsWith('grant'));

describe('helperObjects', () => {
  it('overwrites identity columns on insert for every role', () => {
    const sql = sqlOf(items);
    expect(sql).toContain('CREATE OR REPLACE FUNCTION "fxt"."items_set_identity"()');
    expect(sql).toContain(
      'CREATE OR REPLACE TRIGGER set_identity BEFORE INSERT ON "fxt"."items" FOR EACH ROW EXECUTE FUNCTION "fxt"."items_set_identity"();',
    );
    expect(sql).toContain("NEW.created_by_user_id := current_setting('ctx.user_id')::uuid;");
    expect(sql).toContain('NEW.deleted_at := NULL;');
    expect(sql).toContain('NEW.updated_at := NULL;');
  });

  it('fills the update columns when a dimension or measure changes, and keeps them otherwise', () => {
    const sql = sqlOf(entries);
    expect(sql).toContain('CREATE OR REPLACE TRIGGER set_updated BEFORE UPDATE ON "fxt"."entries"');
    expect(sql).toContain('IF (NEW."amount") IS DISTINCT FROM (OLD."amount") THEN');
    expect(sql).toContain('NEW.updated_by_db_role := session_user;');
    expect(sql).toContain('NEW.updated_at := OLD.updated_at;');
  });

  it('keys functions and triggers apart, so a function can change while its trigger stays (issue #140)', () => {
    expect(helperObjects(settings).map((object) => object.key)).toEqual([
      { kind: 'function', schema: 'fxt', name: 'settings_set_identity' },
      { kind: 'trigger', schema: 'fxt', table: 'settings', name: 'set_identity' },
      { kind: 'function', schema: 'fxt', name: 'settings_set_updated' },
      { kind: 'trigger', schema: 'fxt', table: 'settings', name: 'set_updated' },
      { kind: 'trigger', schema: 'fxt', table: 'settings', name: 'refuse_delete' },
      { kind: 'trigger', schema: 'fxt', table: 'settings', name: 'refuse_truncate' },
      { kind: 'function', schema: 'fxt', name: 'setting_record_change' },
      { kind: 'trigger', schema: 'fxt', table: 'settings', name: 'record_change' },
    ]);
  });

  it('gives each object a key no other object of the table has', () => {
    for (const defined of [users, items, settings, entries, changesOf(items), changesOf(entries)]) {
      const keys = helperObjects(defined).map((object) => JSON.stringify(object.key));
      expect(new Set(keys).size).toBe(keys.length);
    }
  });

  it('refuses an update of a soft-deleted row', () => {
    expect(sqlOf(items)).toContain("RAISE EXCEPTION 'changing a soft-deleted row of %.% is refused'");
  });

  it('fills the deleted columns from the context and the executing login on a soft delete', () => {
    const sql = sqlOf(items);
    expect(sql).toContain('CREATE OR REPLACE TRIGGER soft_delete BEFORE UPDATE ON "fxt"."items"');
    expect(sql).toContain('NEW.deleted_at := clock_timestamp();');
    expect(sql).toContain('NEW.deleted_by_db_role := session_user;');
    expect(sql).not.toContain('CREATE OR REPLACE FUNCTION "fxt"."items_set_identity"() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER');
  });

  it('grants the listed selects, insert on supplied columns only, and update of deleted_at, one object per column', () => {
    expect(grantsOf(items).map((object) => object.sql)).toEqual([
      'GRANT SELECT ("id") ON "fxt"."items" TO "fxt_reader";',
      'GRANT SELECT ("deleted_at") ON "fxt"."items" TO "fxt_reader";',
      'GRANT SELECT ON "fxt"."items" TO "fxt_writer";',
      'GRANT INSERT ("label") ON "fxt"."items" TO "fxt_writer";',
      'GRANT INSERT ("note") ON "fxt"."items" TO "fxt_writer";',
      'GRANT UPDATE ("deleted_at") ON "fxt"."items" TO "fxt_writer";',
    ]);
    expect(grantsOf(items)[3]?.key).toEqual({ kind: 'column-grant', schema: 'fxt', table: 'items', role: 'fxt_writer', privilege: 'insert', column: 'label' });
  });

  it('grants update on dimension and measure columns only', () => {
    expect(grantsOf(entries).map((object) => object.sql)).toContain('GRANT UPDATE ("amount") ON "fxt"."entries" TO "fxt_writer";');
  });

  it('refuses DELETE and TRUNCATE on every table, for every role, as two objects', () => {
    for (const [defined, name] of [
      [items, 'items'],
      [settings, 'settings'],
      [entries, 'entries'],
    ] as const) {
      const sql = sqlOf(defined);
      expect(sql).toContain(`CREATE OR REPLACE TRIGGER refuse_delete BEFORE DELETE ON "fxt"."${name}" FOR EACH ROW EXECUTE FUNCTION sys.refuse_change();`);
      expect(sql).toContain(`CREATE OR REPLACE TRIGGER refuse_truncate BEFORE TRUNCATE ON "fxt"."${name}" FOR EACH STATEMENT EXECUTE FUNCTION sys.refuse_change();`);
    }
  });

  it('forces row-level security on user-data tables only', () => {
    expect(sqlOf(entries)).toContain('ALTER TABLE "fxt"."entries" FORCE ROW LEVEL SECURITY;');
    expect(sqlOf(items)).not.toContain('FORCE ROW LEVEL SECURITY');
  });

  it('gives a table without softDelete or grants no soft-delete trigger and no grants', () => {
    expect(sqlOf(settings)).not.toContain('settings_soft_delete');
    expect(grantsOf(settings)).toEqual([]);
  });

  it('leaves the search indexes to the table, where drizzle-kit writes them', () => {
    expect(sqlOf(items)).not.toContain('_trgm');
    expect(getTableConfig(items).indexes.map((item) => item.config.name)).toEqual(['items_created_at_idx', 'items_label_trgm', 'items_note_trgm']);
    expect(getTableConfig(settings).indexes.map((item) => item.config.name)).toEqual(['settings_created_at_idx']);
  });

  it("gives a change table its own objects, not a record table's", () => {
    const sql = sqlOf(changesOf(items));
    expect(sql).toContain('CREATE OR REPLACE TRIGGER refuse_change BEFORE UPDATE OR DELETE ON "fxt"."item_changes"');
    expect(sql).not.toContain('set_identity');
    expect(sql).not.toContain('record_change');
  });

  it('refuses a table not defined with the helpers', async () => {
    const { pgTable } = await import('drizzle-orm/pg-core');
    expect(() => helperObjects(pgTable('others', { id: text('id') }))).toThrow(TypeError);
  });
});

describe('domainHelperObjects', () => {
  const objects = domainHelperObjects([users, items, settings, entries, changesOf(items), changesOf(entries)]);

  it("grants USAGE on the domain's schema to every role a table grants something, once", () => {
    expect(objects.filter((object) => object.key.schema === 'fxt').map((object) => object.sql)).toEqual([
      'GRANT USAGE ON SCHEMA "fxt" TO "audit_reader";',
      'GRANT USAGE ON SCHEMA "fxt" TO "fxt_reader";',
      'GRANT USAGE ON SCHEMA "fxt" TO "fxt_writer";',
    ]);
  });

  it('grants USAGE on sys to the roles that read a table the matcher indexes, for its operator (ADR 0049)', () => {
    expect(objects.filter((object) => object.key.schema === 'sys').map((object) => object.key)).toEqual([
      { kind: 'schema-usage', schema: 'sys', role: 'fxt_reader' },
      { kind: 'schema-usage', schema: 'sys', role: 'fxt_writer' },
    ]);
  });
});
