import { getTableConfig, type PgColumnBuilderBase, type PgTable } from 'drizzle-orm/pg-core';
import { AUDIT_READER, groupName, roleBase } from 'platform-shared-postgres';
import { buildersOf, columnSpec, generatedDomain, generatedNames, SEEDS } from '../../../tests/functional/support/generated-domain.ts';
import { bigint, changesOf, date, domain, domainHelperObjects, helperObjects, readHelperObjects, table, text, uuid, type TableRead } from '../index.ts';
import { recordName } from '../names.ts';

const sqlOf = (defined: PgTable) =>
  helperObjects(defined)
    .map((object) => object.sql)
    .join('\n');
const grantsOf = (defined: PgTable) => helperObjects(defined).filter((object) => object.key.kind.endsWith('grant'));
const occurrences = (whole: string, part: string) => whole.split(part).length - 1;

describe.each(SEEDS)('generated tables, seed %i', (seed) => {
  const names = generatedNames(seed);
  const owner = generatedDomain(names);
  const schema = owner.domain.name;
  const { reader, writer, users } = owner;
  const identity = () => ({ id: bigint('id', { mode: 'bigint' }).primaryKey().generatedAlwaysAsIdentity() });

  // The searchable column makes soft a table the matcher indexes, so its readers get USAGE on sys (ADR 0099)
  const required = columnSpec(names, { type: 'text', notNull: true, ruled: true, listed: false, searchable: true });
  const optional = columnSpec(names, { type: 'text', notNull: false, ruled: false });
  const softColumns: Record<string, PgColumnBuilderBase> = { ...identity(), ...buildersOf([required, optional]) };
  const softName = names.table();
  const soft = table(owner.domain, softName, {
    kind: 'system',
    softDelete: true,
    grants: { [reader]: [{ select: ['id', 'deletedAt'] }], [writer]: ['select', 'insert', 'soft-delete'] },
    columns: softColumns,
  });
  const bareName = names.table();
  const bare = table(owner.domain, bareName, { kind: 'system', grants: {}, columns: { id: text('id').primaryKey() } });
  const measure = columnSpec(names, { type: 'decimal', notNull: true });
  const ownedName = names.table();
  const ownedColumns: Record<string, PgColumnBuilderBase> = { ...identity(), ...buildersOf([measure]) };
  const owned = table(owner.domain, ownedName, { kind: 'user-data', owner: () => users.id, grants: { [writer]: ['select', 'insert', 'update'] }, columns: ownedColumns });

  // Two create actions with maxDate rules, one column named by both, so each column's check is made once
  const [first, second] = [columnSpec(names, { type: 'date', notNull: true, ruled: false }), columnSpec(names, { type: 'date', ruled: false })];
  const ruledName = names.table();
  const ruledColumns: Record<string, PgColumnBuilderBase> = { id: uuid('id').primaryKey().defaultRandom(), [first.key]: date(first.name).notNull(), [second.key]: date(second.name) };
  const ruled = table(owner.domain, ruledName, {
    kind: 'user-data',
    owner: () => users.id,
    grants: { [writer]: ['select', 'insert', 'update'] },
    columns: ruledColumns,
    actions: [
      { name: names.action(), kind: 'create', rules: [{ field: first.key, kind: 'maxDate', bound: 'today' }] },
      {
        name: names.action(),
        kind: 'create',
        rules: [
          { field: first.key, kind: 'maxDate', bound: 'today' },
          { field: second.key, kind: 'maxDate', bound: 'today' },
        ],
      },
    ],
  });
  const quoted = (name: string) => `"${schema}"."${name}"`;

  describe('helperObjects', () => {
    it('overwrites identity columns on insert for every role', () => {
      const sql = sqlOf(soft);
      expect(sql).toContain(`CREATE OR REPLACE FUNCTION ${quoted(`${softName}_set_identity`)}()`);
      expect(sql).toContain(
        `CREATE OR REPLACE TRIGGER set_identity BEFORE INSERT ON ${quoted(softName)} FOR EACH ROW EXECUTE FUNCTION ${quoted(`${softName}_set_identity`)}();`,
      );
      expect(sql).toContain("NEW.created_by_user_id := current_setting('ctx.user_id')::uuid;");
      expect(sql).toContain('NEW.deleted_at := NULL;');
      expect(sql).toContain('NEW.updated_at := NULL;');
    });

    it('fills the update columns when a dimension or measure changes, and keeps them otherwise', () => {
      const sql = sqlOf(owned);
      expect(sql).toContain(`CREATE OR REPLACE TRIGGER set_updated BEFORE UPDATE ON ${quoted(ownedName)}`);
      expect(sql).toContain(`IF (NEW."${measure.name}") IS DISTINCT FROM (OLD."${measure.name}") THEN`);
      // The acting role, as the identity trigger records it: a login's group, or the unit of work's (ADR 0070)
      expect(sql).toContain('NEW.updated_by_db_role := current_user;');
      expect(sql).toContain('NEW.updated_at := OLD.updated_at;');
    });

    it('keys functions and triggers apart, so a function can change while its trigger stays (issue #140)', () => {
      expect(helperObjects(bare).map((object) => object.key)).toEqual([
        { kind: 'function', schema, name: `${bareName}_set_identity` },
        { kind: 'trigger', schema, table: bareName, name: 'set_identity' },
        { kind: 'function', schema, name: `${bareName}_set_updated` },
        { kind: 'trigger', schema, table: bareName, name: 'set_updated' },
        { kind: 'trigger', schema, table: bareName, name: 'refuse_delete' },
        { kind: 'trigger', schema, table: bareName, name: 'refuse_truncate' },
        { kind: 'function', schema, name: `${recordName(bareName)}_record_change` },
        { kind: 'trigger', schema, table: bareName, name: 'record_change' },
      ]);
    });

    it("refuses a date after today in the request's time zone, once per column the table's actions rule", () => {
      const sql = sqlOf(ruled);
      expect(sql).toContain(`CREATE OR REPLACE FUNCTION ${quoted(`${ruledName}_validate`)}()`);
      expect(sql).toContain(
        `CREATE OR REPLACE TRIGGER validate BEFORE INSERT OR UPDATE ON ${quoted(ruledName)} FOR EACH ROW EXECUTE FUNCTION ${quoted(`${ruledName}_validate`)}();`,
      );
      // UTC when the request names no time zone
      expect(sql).toContain("coalesce(nullif(current_setting('ctx.time_zone', true), ''), 'UTC')");
      const constraints = [first, second].map((spec) => `USING ERRCODE = 'check_violation', CONSTRAINT = '${ruledName}_${spec.name}_max_date';`);
      for (const [index, spec] of [first, second].entries()) {
        // An update that leaves the date alone passes
        expect(sql).toContain(`(TG_OP = 'INSERT' OR NEW."${spec.name}" IS DISTINCT FROM OLD."${spec.name}")`);
        expect(occurrences(sql, constraints[index] ?? '')).toBe(1);
      }
      // In the order the actions first name them
      expect(sql.indexOf(constraints[0] ?? '')).toBeLessThan(sql.indexOf(constraints[1] ?? ''));
    });

    it('adds no validate trigger to a table whose actions have no rules', () => {
      expect(helperObjects(owned).map((object) => object.key)).not.toContainEqual({ kind: 'trigger', schema, table: ownedName, name: 'validate' });
    });

    it('gives each object a key no other object of the table has', () => {
      for (const defined of [users, soft, bare, owned, ruled, changesOf(soft), changesOf(owned)]) {
        const keys = helperObjects(defined).map((object) => JSON.stringify(object.key));
        expect(new Set(keys).size).toBe(keys.length);
      }
    });

    it('refuses an update of a soft-deleted row', () => {
      expect(sqlOf(soft)).toContain("RAISE EXCEPTION 'changing a soft-deleted row of %.% is refused'");
    });

    it('fills the deleted columns from the context and the acting role on a soft delete', () => {
      const sql = sqlOf(soft);
      expect(sql).toContain(`CREATE OR REPLACE TRIGGER soft_delete BEFORE UPDATE ON ${quoted(softName)}`);
      expect(sql).toContain('NEW.deleted_at := clock_timestamp();');
      expect(sql).toContain('NEW.deleted_by_db_role := current_user;');
      expect(sql).not.toContain(`CREATE OR REPLACE FUNCTION ${quoted(`${softName}_set_identity`)}() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER`);
    });

    it('grants the listed selects, insert on supplied columns only, and update of deleted_at, one object per column', () => {
      expect(grantsOf(soft).map((object) => object.sql)).toEqual([
        `GRANT SELECT ("id") ON ${quoted(softName)} TO "${reader}";`,
        `GRANT SELECT ("deleted_at") ON ${quoted(softName)} TO "${reader}";`,
        `GRANT SELECT ON ${quoted(softName)} TO "${writer}";`,
        `GRANT INSERT ("${required.name}") ON ${quoted(softName)} TO "${writer}";`,
        `GRANT INSERT ("${optional.name}") ON ${quoted(softName)} TO "${writer}";`,
        `GRANT UPDATE ("deleted_at") ON ${quoted(softName)} TO "${writer}";`,
      ]);
      expect(grantsOf(soft)[3]?.key).toEqual({ kind: 'column-grant', schema, table: softName, role: writer, privilege: 'insert', column: required.name });
    });

    it('grants update on dimension and measure columns only', () => {
      expect(grantsOf(owned).map((object) => object.sql)).toContain(`GRANT UPDATE ("${measure.name}") ON ${quoted(ownedName)} TO "${writer}";`);
    });

    it('refuses DELETE and TRUNCATE on every table, for every role, as two objects', () => {
      const tables: readonly (readonly [PgTable, string])[] = [
        [soft, softName],
        [bare, bareName],
        [owned, ownedName],
      ];
      for (const [defined, name] of tables) {
        const sql = sqlOf(defined);
        expect(sql).toContain(`CREATE OR REPLACE TRIGGER refuse_delete BEFORE DELETE ON ${quoted(name)} FOR EACH ROW EXECUTE FUNCTION sys.refuse_change();`);
        expect(sql).toContain(`CREATE OR REPLACE TRIGGER refuse_truncate BEFORE TRUNCATE ON ${quoted(name)} FOR EACH STATEMENT EXECUTE FUNCTION sys.refuse_change();`);
      }
    });

    it('forces row-level security on user-data tables only', () => {
      expect(sqlOf(owned)).toContain(`ALTER TABLE ${quoted(ownedName)} FORCE ROW LEVEL SECURITY;`);
      expect(sqlOf(soft)).not.toContain('FORCE ROW LEVEL SECURITY');
    });

    it('gives a table without softDelete or grants no soft-delete trigger and no grants', () => {
      expect(sqlOf(bare)).not.toContain(`${bareName}_soft_delete`);
      expect(grantsOf(bare)).toEqual([]);
    });

    it('leaves the search indexes to the table, where drizzle-kit writes them', () => {
      expect(sqlOf(soft)).not.toContain('_trgm');
      expect(getTableConfig(soft).indexes.map((item) => item.config.name)).toEqual([`${softName}_created_at_idx`, `${softName}_${required.name}_trgm`]);
      expect(getTableConfig(bare).indexes.map((item) => item.config.name)).toEqual([`${bareName}_created_at_idx`]);
    });

    it("gives a change table its own objects, not a record table's", () => {
      const sql = sqlOf(changesOf(soft));
      expect(sql).toContain(`CREATE OR REPLACE TRIGGER refuse_change BEFORE UPDATE OR DELETE ON ${quoted(`${recordName(softName)}_changes`)}`);
      expect(sql).not.toContain('set_identity');
      expect(sql).not.toContain('record_change');
    });

    it('refuses a table not defined with the helpers', async () => {
      const { pgTable } = await import('drizzle-orm/pg-core');
      expect(() => helperObjects(pgTable(names.table(), { id: text('id') }))).toThrow(TypeError);
    });
  });

  describe('domainHelperObjects', () => {
    const objects = domainHelperObjects([users, soft, bare, owned, changesOf(soft), changesOf(owned)]);

    it("grants USAGE on the domain's schema to every role a table grants something, once", () => {
      // The change tables grant the audit reader SELECT, so it gets USAGE too
      expect(objects.filter((object) => object.key.schema === schema).map((object) => object.sql)).toEqual(
        [AUDIT_READER, reader, writer].sort().map((role) => `GRANT USAGE ON SCHEMA "${schema}" TO "${role}";`),
      );
    });

    it('grants USAGE on sys to the roles that read a table the matcher indexes, for its operator (ADR 0049)', () => {
      expect(objects.filter((object) => object.key.schema === 'sys').map((object) => object.key)).toEqual(
        [reader, writer].sort().map((role) => ({ kind: 'schema-usage', schema: 'sys', role })),
      );
    });
  });

  describe('reads of another domain (ADR 0073)', () => {
    const dependentName = names.domain();
    const dependentReader = groupName(roleBase(dependentName, 'reader'));
    const reads: readonly TableRead[] = [{ table: soft, select: ['id'] }];
    const dependent = domain(dependentName, { dependsOn: [schema], reads: { [dependentReader]: reads } });
    const own = table(dependent, names.table(), { kind: 'system', grants: { [dependentReader]: ['select'] }, columns: { id: text('id').primaryKey() } });

    it("gives the column grants the read table gives its own role for those columns, and USAGE on that table's schema and sys", () => {
      // The soft-delete table grants its reader SELECT on id and deleted_at itself, and the matcher indexes it (see above)
      const read = readHelperObjects(reader, [{ table: soft, select: ['id', 'deletedAt'] }]);
      const ownGrants = grantsOf(soft).filter((object) => object.key.kind === 'column-grant' && object.key.role === reader);
      expect(read.filter((object) => object.key.kind === 'column-grant')).toEqual(ownGrants);
      expect(read.filter((object) => object.key.kind === 'schema-usage').map((object) => object.key)).toEqual([
        { kind: 'schema-usage', schema, role: reader },
        { kind: 'schema-usage', schema: 'sys', role: reader },
      ]);
    });

    it('gives no USAGE on sys for a read table without a searchable column (ADR 0099)', () => {
      const read = readHelperObjects(writer, [{ table: owned, select: ['id'] }]);
      expect(read.filter((object) => object.key.kind === 'schema-usage').map((object) => object.key)).toEqual([{ kind: 'schema-usage', schema, role: writer }]);
    });

    it("adds the domain's reads to its own objects", () => {
      expect(domainHelperObjects([own])).toEqual(expect.arrayContaining(readHelperObjects(dependentReader, reads)));
    });

    it('refuses a read of a domain the reading domain does not depend on', () => {
      const loneName = names.domain();
      const lone = domain(loneName, { reads: { [groupName(roleBase(loneName, 'reader'))]: reads } });
      const things = table(lone, names.table(), { kind: 'system', grants: {}, columns: { id: text('id').primaryKey() } });
      expect(() => domainHelperObjects([things])).toThrow(TypeError);
    });

    it('refuses the tables of two domains, whose reads would mix', () => {
      expect(() => domainHelperObjects([soft, own])).toThrow(TypeError);
    });

    it('refuses a reading group whose name is not a plain role name', () => {
      const offRule = `${names.word().toUpperCase()}-${names.word()}`;
      expect(() => domain(names.domain(), { dependsOn: [schema], reads: { [offRule]: reads } })).toThrow(TypeError);
    });
  });
});
