import { getTableColumns } from 'drizzle-orm';
import { getTableConfig, PgDialect, type PgTable } from 'drizzle-orm/pg-core';
import { changeTableObjects, recordChangeObjects } from '../history.ts';
import { bigint, changesOf, column, domain, numeric, requiredTables, table, text, uuid } from '../index.ts';
import { recordName } from '../names.ts';

const dialect = new PgDialect();
const fxt = domain('fxt');
const users = table(fxt, 'users', { kind: 'system', users: true, grants: {}, columns: { id: uuid('id').primaryKey() } });
const categories = table(fxt, 'categories', { kind: 'system', grants: {}, columns: { id: text('id').primaryKey() } });
const entries = table(fxt, 'entries', {
  kind: 'user-data',
  softDelete: true,
  owner: () => users.id,
  grants: { fxt_reader: ['select'], fxt_writer: ['select', 'insert', 'update', 'soft-delete'] },
  columns: {
    id: bigint('id', { mode: 'bigint' }).primaryKey().generatedAlwaysAsIdentity(),
    amount: column(numeric('amount', { precision: 12, scale: 2 }).notNull()),
  },
});

const columnNames = (defined: PgTable) => Object.values(getTableColumns(defined)).map((item) => item.name);

function references(defined: PgTable) {
  return getTableConfig(defined).foreignKeys.map((key) => {
    const reference = key.reference();
    return {
      columns: reference.columns.map((item) => item.name),
      table: getTableConfig(reference.foreignTable).name,
      foreignColumns: reference.foreignColumns.map((item) => item.name),
    };
  });
}

describe('recordName', () => {
  it.each([
    ['expenses', 'expense'],
    ['categories', 'category'],
    ['users', 'user'],
  ])('makes %s singular', (plural, singular) => {
    expect(recordName(plural)).toBe(singular);
  });

  it('refuses a name that is not plural', () => {
    expect(() => recordName('history')).toThrow(TypeError);
  });
});

describe('changesOf', () => {
  it("names the change table after the singular record, in the record's schema", () => {
    const { name, schema } = getTableConfig(changesOf(categories));
    expect([schema, name]).toEqual(['fxt', 'category_changes']);
  });

  it("gives every change row the event's trace, and the row owner for user data only", () => {
    expect(columnNames(changesOf(entries))).toEqual(
      expect.arrayContaining(['id', 'entry_id', 'owner_user_id', 'kind', 'before', 'after', 'trace_id', 'span_id', 'created_at', 'created_by_db_role']),
    );
    expect(columnNames(changesOf(categories))).toEqual(expect.arrayContaining(['category_id', 'trace_id', 'span_id']));
    expect(columnNames(changesOf(categories))).not.toContain('owner_user_id');
  });

  it('references the record and, for user data, the row owner', () => {
    expect(references(changesOf(entries))).toEqual(
      expect.arrayContaining([
        { columns: ['entry_id'], table: 'entries', foreignColumns: ['id'] },
        { columns: ['owner_user_id'], table: 'users', foreignColumns: ['id'] },
        { columns: ['created_by_user_id'], table: 'users', foreignColumns: ['id'] },
      ]),
    );
    expect(references(changesOf(categories))).toEqual([
      { columns: ['category_id'], table: 'categories', foreignColumns: ['id'] },
      { columns: ['created_by_user_id'], table: 'users', foreignColumns: ['id'] },
    ]);
  });

  it('checks the kind against the audit actions and the trace and span ids against their formats', () => {
    const checks = getTableConfig(changesOf(entries)).checks.map((item) => [item.name, dialect.sqlToQuery(item.value).sql]);
    expect(checks).toEqual([
      ['entry_changes_kind_check', "kind IN ('created', 'updated', 'soft_deleted')"],
      ['entry_changes_trace_id_check', "trace_id ~ '^[0-9a-f]{32}$'"],
      ['entry_changes_span_id_check', "span_id ~ '^[0-9a-f]{16}$'"],
    ]);
  });

  it('indexes created_at, the record id, and the trace id', () => {
    expect(getTableConfig(changesOf(entries)).indexes.map((item) => item.config.name)).toEqual([
      'entry_changes_created_at_idx',
      'entry_changes_entry_id_idx',
      'entry_changes_trace_id_idx',
    ]);
  });

  it("adds policies to a user-data record's change table only", () => {
    expect(getTableConfig(changesOf(entries)).policies.map((item) => item.name)).toEqual(['audit_read_every_user', 'history_insert', 'read_accessible_changes']);
    expect(getTableConfig(changesOf(categories)).policies).toEqual([]);
  });

  it('returns the same object each time', () => {
    expect(changesOf(entries)).toBe(changesOf(entries));
  });
});

describe('requiredTables', () => {
  it("requires a record table's change table, and nothing for a change table", () => {
    const [required, ...rest] = requiredTables(entries);
    expect(required).toBe(changesOf(entries));
    expect(rest).toEqual([]);
    expect(requiredTables(changesOf(entries))).toEqual([]);
  });
});

const joined = (objects: readonly { sql: string }[]) => objects.map((object) => object.sql).join('\n');

describe('recordChangeObjects', () => {
  const sql = joined(recordChangeObjects(entries));

  it('is a function and its trigger, each its own object', () => {
    expect(recordChangeObjects(entries).map((object) => object.key)).toEqual([
      { kind: 'function', schema: 'fxt', name: 'entry_record_change' },
      { kind: 'trigger', schema: 'fxt', table: 'entries', name: 'record_change' },
    ]);
  });

  it('writes change rows from a SECURITY DEFINER trigger with a fixed search path', () => {
    expect(sql).toContain(
      'CREATE OR REPLACE FUNCTION "fxt"."entry_record_change"() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$',
    );
    expect(sql).toContain('CREATE OR REPLACE TRIGGER record_change AFTER INSERT OR UPDATE ON "fxt"."entries"');
  });

  it("puts the event's trace on the change row", () => {
    expect(sql).toContain('INSERT INTO "fxt"."entry_changes" ("entry_id", owner_user_id, kind, before, after, trace_id, span_id,');
    expect(sql).toContain("current_setting('ctx.trace_id'), NULLIF(current_setting('ctx.span_id', true), '')");
  });

  it('records every value as text, an update of a dimension or measure, and a soft delete', () => {
    expect(sql).toContain("'amount', NEW.\"amount\"::text");
    expect(sql).toContain("'soft_deleted', jsonb_build_object(");
    expect(sql).toContain('ELSIF (NEW."amount") IS DISTINCT FROM (OLD."amount") THEN');
    expect(sql).toContain("'updated', jsonb_build_object(");
    expect(sql).toContain('NEW.updated_at, NEW.updated_by_user_id');
    expect(joined(recordChangeObjects(categories))).not.toContain("'soft_deleted', jsonb_build_object(");
  });

  it('refuses a change to a key or identity column', () => {
    expect(sql).toContain(
      'ELSIF (NEW."id", NEW."owner_user_id", NEW."created_at", NEW."created_by_user_id", NEW."created_by_app_id", NEW."created_by_app_version", NEW."created_by_db_role") IS DISTINCT FROM',
    );
    expect(sql).toContain("ERRCODE = 'feature_not_supported'");
  });

  it('checks the key and identity columns before a soft delete, so a soft delete cannot carry an identity change', () => {
    const refusal = sql.indexOf('ELSIF (NEW."id", NEW."owner_user_id", NEW."created_at"');
    const softDelete = sql.indexOf('ELSIF OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN');
    expect(refusal).toBeGreaterThan(-1);
    expect(softDelete).toBeGreaterThan(refusal);
  });

  it('creates no tables and no link rows', () => {
    expect(sql).not.toContain('CREATE TABLE');
    expect(sql).not.toContain('log_link');
  });
});

describe('changeTableObjects', () => {
  const objects = changeTableObjects(changesOf(entries));
  const sql = joined(objects);

  it('keeps the change table append-only and readable by audit_reader and the record readers', () => {
    expect(sql).toContain('CREATE OR REPLACE TRIGGER refuse_change BEFORE UPDATE OR DELETE ON "fxt"."entry_changes"');
    expect(sql).toContain('CREATE OR REPLACE TRIGGER refuse_truncate BEFORE TRUNCATE ON "fxt"."entry_changes"');
    expect(sql.split('\n').filter((line) => line.startsWith('GRANT'))).toEqual([
      'GRANT SELECT ON "fxt"."entry_changes" TO "audit_reader";',
      'GRANT SELECT ON "fxt"."entry_changes" TO "fxt_reader";',
    ]);
  });

  it('keys each refusal, the FORCE, and each grant on its own', () => {
    expect(objects.map((object) => object.key)).toEqual([
      { kind: 'trigger', schema: 'fxt', table: 'entry_changes', name: 'refuse_change' },
      { kind: 'trigger', schema: 'fxt', table: 'entry_changes', name: 'refuse_truncate' },
      { kind: 'force-rls', schema: 'fxt', table: 'entry_changes' },
      { kind: 'table-grant', schema: 'fxt', table: 'entry_changes', role: 'audit_reader', privilege: 'select' },
      { kind: 'table-grant', schema: 'fxt', table: 'entry_changes', role: 'fxt_reader', privilege: 'select' },
    ]);
  });

  it("forces row-level security on a user-data record's change table only", () => {
    expect(sql).toContain('ALTER TABLE "fxt"."entry_changes" FORCE ROW LEVEL SECURITY;');
    expect(joined(changeTableObjects(changesOf(categories)))).not.toContain('ROW LEVEL SECURITY');
  });

  it('refuses a record table', () => {
    expect(() => changeTableObjects(entries)).toThrow(TypeError);
  });
});
