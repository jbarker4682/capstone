import { getTableColumns } from 'drizzle-orm';
import { getTableConfig, PgDialect, type PgColumnBuilderBase, type PgTable } from 'drizzle-orm/pg-core';
import { AUDIT_READER } from 'platform-shared-postgres';
import { buildersOf, columnSpec, generatedDomain, generatedNames, SEEDS } from '../../../tests/functional/support/generated-domain.ts';
import { changeTableObjects, recordChangeObjects } from '../history.ts';
import { bigint, changesOf, requiredTables, table, text } from '../index.ts';
import { recordName } from '../names.ts';

const dialect = new PgDialect();
const columnNames = (defined: PgTable) => Object.values(getTableColumns(defined)).map((item) => item.name);
const joined = (objects: readonly { sql: string }[]) => objects.map((object) => object.sql).join('\n');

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

describe.each(SEEDS)('generated record tables, seed %i', (seed) => {
  const names = generatedNames(seed);
  const owner = generatedDomain(names);
  const schema = owner.domain.name;
  const usersName = getTableConfig(owner.users).name;

  // A plural in -ies, whose record name ends in -y
  const stem = names.word();
  const sharedName = `${stem}ies`;
  const shared = table(owner.domain, sharedName, { kind: 'system', grants: {}, columns: { id: text('id').primaryKey() } });
  const measure = columnSpec(names, { type: 'decimal', notNull: true });
  const ownedName = names.table();
  const ownedColumns: Record<string, PgColumnBuilderBase> = { id: bigint('id', { mode: 'bigint' }).primaryKey().generatedAlwaysAsIdentity(), ...buildersOf([measure]) };
  const owned = table(owner.domain, ownedName, {
    kind: 'user-data',
    softDelete: true,
    owner: () => owner.users.id,
    grants: { [owner.reader]: ['select'], [owner.writer]: ['select', 'insert', 'update', 'soft-delete'] },
    columns: ownedColumns,
  });
  const [ownedRecord, sharedRecord] = [ownedName.slice(0, -1), `${stem}y`];
  const ownedChanges = `${ownedRecord}_changes`;

  describe('recordName', () => {
    it('makes a plural singular', () => {
      expect([recordName(ownedName), recordName(sharedName), recordName(usersName)]).toEqual([ownedRecord, sharedRecord, usersName.slice(0, -1)]);
    });

    it('refuses a name that is not plural', () => {
      expect(() => recordName(`${names.word()}x`)).toThrow(TypeError);
    });
  });

  describe('changesOf', () => {
    it("names the change table after the singular record, in the record's schema", () => {
      const { name, schema: changeSchema } = getTableConfig(changesOf(shared));
      expect([changeSchema, name]).toEqual([schema, `${sharedRecord}_changes`]);
    });

    it("gives every change row the event's trace, and the row owner for user data only", () => {
      expect(columnNames(changesOf(owned))).toEqual(
        expect.arrayContaining(['id', `${ownedRecord}_id`, 'owner_user_id', 'kind', 'before', 'after', 'trace_id', 'span_id', 'created_at', 'created_by_db_role']),
      );
      expect(columnNames(changesOf(shared))).toEqual(expect.arrayContaining([`${sharedRecord}_id`, 'trace_id', 'span_id']));
      expect(columnNames(changesOf(shared))).not.toContain('owner_user_id');
    });

    it('references the record and, for user data, the row owner', () => {
      expect(references(changesOf(owned))).toEqual(
        expect.arrayContaining([
          { columns: [`${ownedRecord}_id`], table: ownedName, foreignColumns: ['id'] },
          { columns: ['owner_user_id'], table: usersName, foreignColumns: ['id'] },
          { columns: ['created_by_user_id'], table: usersName, foreignColumns: ['id'] },
        ]),
      );
      expect(references(changesOf(shared))).toEqual([
        { columns: [`${sharedRecord}_id`], table: sharedName, foreignColumns: ['id'] },
        { columns: ['created_by_user_id'], table: usersName, foreignColumns: ['id'] },
      ]);
    });

    it('checks the kind against the audit actions and the trace and span ids against their formats', () => {
      const checks = getTableConfig(changesOf(owned)).checks.map((item) => [item.name, dialect.sqlToQuery(item.value).sql]);
      expect(checks).toEqual([
        [`${ownedRecord}_changes_kind_check`, "kind IN ('created', 'updated', 'soft_deleted')"],
        [`${ownedRecord}_changes_trace_id_check`, "trace_id ~ '^[0-9a-f]{32}$'"],
        [`${ownedRecord}_changes_span_id_check`, "span_id ~ '^[0-9a-f]{16}$'"],
      ]);
    });

    it('indexes created_at, the record id, and the trace id', () => {
      expect(getTableConfig(changesOf(owned)).indexes.map((item) => item.config.name)).toEqual([
        `${ownedChanges}_created_at_idx`,
        `${ownedChanges}_${ownedRecord}_id_idx`,
        `${ownedChanges}_trace_id_idx`,
      ]);
    });

    it("adds policies to a user-data record's change table only", () => {
      expect(getTableConfig(changesOf(owned)).policies.map((item) => item.name)).toEqual(['audit_read_every_user', 'history_insert', 'read_accessible_changes']);
      expect(getTableConfig(changesOf(shared)).policies).toEqual([]);
    });

    it('returns the same object each time', () => {
      expect(changesOf(owned)).toBe(changesOf(owned));
    });
  });

  describe('requiredTables', () => {
    it("requires a record table's change table, and nothing for a change table", () => {
      const [required, ...rest] = requiredTables(owned);
      expect(required).toBe(changesOf(owned));
      expect(rest).toEqual([]);
      expect(requiredTables(changesOf(owned))).toEqual([]);
    });
  });

  describe('recordChangeObjects', () => {
    const sql = joined(recordChangeObjects(owned));
    const column = measure.name;

    it('is a function and its trigger, each its own object', () => {
      expect(recordChangeObjects(owned).map((object) => object.key)).toEqual([
        { kind: 'function', schema, name: `${ownedRecord}_record_change` },
        { kind: 'trigger', schema, table: ownedName, name: 'record_change' },
      ]);
    });

    it('writes change rows from a SECURITY DEFINER trigger with a fixed search path', () => {
      expect(sql).toContain(
        `CREATE OR REPLACE FUNCTION "${schema}"."${ownedRecord}_record_change"() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$`,
      );
      expect(sql).toContain(`CREATE OR REPLACE TRIGGER record_change AFTER INSERT OR UPDATE ON "${schema}"."${ownedName}"`);
    });

    it("puts the event's trace on the change row", () => {
      expect(sql).toContain(`INSERT INTO "${schema}"."${ownedChanges}" ("${ownedRecord}_id", owner_user_id, kind, before, after, trace_id, span_id,`);
      expect(sql).toContain("current_setting('ctx.trace_id'), NULLIF(current_setting('ctx.span_id', true), '')");
    });

    it('records the group the writer acts as, or the login when it acts as itself (ADR 0070)', () => {
      // SECURITY DEFINER makes current_user the owner, so the actor comes from the role setting, not current_user
      const actor = "coalesce(nullif(current_setting('role'), 'none'), session_user)";
      for (const event of ['created', 'updated', 'deleted']) {
        expect(sql).toContain(`NEW.${event}_by_app_version, ${actor});`);
      }
    });

    it('records every value as text, an update of a dimension or measure, and a soft delete', () => {
      expect(sql).toContain(`'${column}', NEW."${column}"::text`);
      expect(sql).toContain("'soft_deleted', jsonb_build_object(");
      expect(sql).toContain(`ELSIF (NEW."${column}") IS DISTINCT FROM (OLD."${column}") THEN`);
      expect(sql).toContain("'updated', jsonb_build_object(");
      expect(sql).toContain('NEW.updated_at, NEW.updated_by_user_id');
      expect(joined(recordChangeObjects(shared))).not.toContain("'soft_deleted', jsonb_build_object(");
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
    const objects = changeTableObjects(changesOf(owned));
    const sql = joined(objects);
    const changes = `"${schema}"."${ownedChanges}"`;

    it('keeps the change table append-only and readable by the audit reader and the record readers', () => {
      expect(sql).toContain(`CREATE OR REPLACE TRIGGER refuse_change BEFORE UPDATE OR DELETE ON ${changes}`);
      expect(sql).toContain(`CREATE OR REPLACE TRIGGER refuse_truncate BEFORE TRUNCATE ON ${changes}`);
      expect(sql.split('\n').filter((line) => line.startsWith('GRANT'))).toEqual([
        `GRANT SELECT ON ${changes} TO "${AUDIT_READER}";`,
        `GRANT SELECT ON ${changes} TO "${owner.reader}";`,
      ]);
    });

    it('keys each refusal, the FORCE, and each grant on its own', () => {
      expect(objects.map((object) => object.key)).toEqual([
        { kind: 'trigger', schema, table: ownedChanges, name: 'refuse_change' },
        { kind: 'trigger', schema, table: ownedChanges, name: 'refuse_truncate' },
        { kind: 'force-rls', schema, table: ownedChanges },
        { kind: 'table-grant', schema, table: ownedChanges, role: AUDIT_READER, privilege: 'select' },
        { kind: 'table-grant', schema, table: ownedChanges, role: owner.reader, privilege: 'select' },
      ]);
    });

    it("forces row-level security on a user-data record's change table only", () => {
      expect(sql).toContain(`ALTER TABLE ${changes} FORCE ROW LEVEL SECURITY;`);
      expect(joined(changeTableObjects(changesOf(shared)))).not.toContain('ROW LEVEL SECURITY');
    });

    it('refuses a record table', () => {
      expect(() => changeTableObjects(owned)).toThrow(TypeError);
    });
  });
});
