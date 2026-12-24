import { groupsOf, type DomainDescriptor } from 'platform-shared-iam-data';
import { AUDIT_READER, DB_MIGRATOR_GROUP, sql } from 'platform-shared-postgres';
import {
  AUDITOR,
  INSTALLED_DOMAINS,
  login,
  migrateTenant,
  newTenant,
  open,
  type Installed,
} from './installed-tenant.ts';

// SC-003 for every table, present and future: each rule is checked against the installed catalog, derived from the
// injected domain descriptors so a new domain or table is covered without hard-coding schema, role, or table lists.

const IDENTITY = ['created_at', 'created_by_user_id', 'created_by_app_id', 'created_by_app_version', 'created_by_db_role'];
const UPDATED = ['updated_at', 'updated_by_user_id', 'updated_by_app_id', 'updated_by_app_version', 'updated_by_db_role'];
// Every policy name the helpers give a user-data table; which of them a table has follows its grants (policies.ts)
const USER_DATA_POLICIES = ['read_accessible_non_deleted', 'read_accessible_all', 'insert_own', 'update_accessible', 'audit_read_every_user'];
const CHANGE_POLICIES = ['audit_read_every_user', 'history_insert', 'read_accessible_changes'];
const FORBIDDEN = ['DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'];
// pg_trigger.tgtype bits (PostgreSQL's TRIGGER_TYPE_*)
const ROW = 1;
const BEFORE = 2;
const DELETE = 8;
const UPDATE = 16;
const TRUNCATE = 32;

interface ForeignKey {
  readonly column: string;
  readonly references: string;
}

interface Table {
  readonly name: string;
  readonly rls: boolean;
  readonly force_rls: boolean;
  readonly columns: string[];
  readonly leading_index_columns: string[];
  readonly trigram_columns: string[];
  readonly foreign_keys: ForeignKey[];
  readonly policies: string[];
  readonly refusal_triggers: number[];
  readonly forbidden_privileges: string[];
  /** The service groups holding UPDATE on any column. */
  readonly update_groups: string[];
  /** The service groups that read and do nothing else, as `changeReaders` chooses them (policies.ts). */
  readonly read_only_groups: string[];
}

// The app has no schema library, so rows are checked by hand, as install.test.ts does
function field(row: unknown, key: string): unknown {
  return typeof row === 'object' && row !== null ? Reflect.get(row, key) : undefined;
}

function texts(row: unknown, key: string): string[] {
  const value = field(row, key);
  if (!Array.isArray(value) || !value.every((item) => typeof item === 'string')) {throw new TypeError(`expected text[] in ${key}`);}
  return value;
}

function textOf(row: unknown, key: string): string {
  const value = field(row, key);
  if (typeof value !== 'string') {throw new TypeError(`expected text in ${key}`);}
  return value;
}

function flag(row: unknown, key: string): boolean {
  const value = field(row, key);
  if (typeof value !== 'boolean') {throw new TypeError(`expected a boolean in ${key}`);}
  return value;
}

function tableRow(row: unknown): Table {
  const keys = field(row, 'foreign_keys');
  const types = field(row, 'refusal_triggers');
  if (!Array.isArray(keys) || !Array.isArray(types) || !types.every((type) => typeof type === 'number')) {
    throw new TypeError('expected foreign_keys and refusal_triggers arrays');
  }
  return {
    name: textOf(row, 'name'),
    rls: flag(row, 'rls'),
    force_rls: flag(row, 'force_rls'),
    columns: texts(row, 'columns'),
    leading_index_columns: texts(row, 'leading_index_columns'),
    trigram_columns: texts(row, 'trigram_columns'),
    foreign_keys: keys.map((key: unknown) => ({ column: textOf(key, 'column'), references: textOf(key, 'references') })),
    policies: texts(row, 'policies'),
    refusal_triggers: types,
    forbidden_privileges: texts(row, 'forbidden_privileges'),
    update_groups: texts(row, 'update_groups'),
    read_only_groups: texts(row, 'read_only_groups'),
  };
}

async function defaultSetup(domains: readonly DomainDescriptor[]): Promise<Installed> {
  const installed = await newTenant(domains);
  await migrateTenant(installed);
  return installed;
}

/**
 * Registers the T054 whole-schema catalog checks for `domains`. When `prepare` is passed (as in
 * `schema-change.test.ts`), it reuses that already-migrated tenant; otherwise it installs a fresh tenant.
 */
export function schemaRules(
  domains: readonly DomainDescriptor[] = INSTALLED_DOMAINS,
  prepare: () => Promise<Installed> = () => defaultSetup(domains),
): void {
  const schemas = [...new Set(domains.map((domain) => domain.name)), 'sys'];
  const groups = groupsOf(domains);
  const roles = [DB_MIGRATOR_GROUP, ...groups];
  const expectedUserData = domains.flatMap((domain) => domain.userDataTables).sort();
  const matched = domains.flatMap((domain) => domain.matchedColumns);

  let tables: Table[];

  beforeAll(async () => {
    const installed = await prepare();
    const auditor = open(login(installed.tenant, AUDITOR));
    // One row per table with every catalog fact the rules need; single-column foreign keys only, which is all the
    // helpers make
    tables = await auditor.query(
      sql`SELECT n.nspname || '.' || c.relname AS name, c.relrowsecurity AS rls, c.relforcerowsecurity AS force_rls,
        ARRAY(SELECT a.attname::text FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped) AS columns,
        ARRAY(SELECT a.attname::text FROM pg_index i JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = i.indkey[0]
          WHERE i.indrelid = c.oid) AS leading_index_columns,
        ARRAY(SELECT a.attname::text FROM pg_index i
          JOIN pg_class ic ON ic.oid = i.indexrelid JOIN pg_am am ON am.oid = ic.relam
          JOIN pg_opclass oc ON oc.oid = i.indclass[0]
          JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = i.indkey[0]
          WHERE i.indrelid = c.oid AND am.amname = 'gin' AND oc.opcname = 'gin_trgm_ops' AND oc.opcnamespace = 'sys'::regnamespace) AS trigram_columns,
        COALESCE((SELECT jsonb_agg(jsonb_build_object('column', a.attname, 'references', fn.nspname || '.' || f.relname))
          FROM pg_constraint k
          JOIN pg_attribute a ON a.attrelid = k.conrelid AND a.attnum = k.conkey[1]
          JOIN pg_class f ON f.oid = k.confrelid JOIN pg_namespace fn ON fn.oid = f.relnamespace
          WHERE k.conrelid = c.oid AND k.contype = 'f' AND cardinality(k.conkey) = 1), '[]'::jsonb) AS foreign_keys,
        ARRAY(SELECT p.polname::text FROM pg_policy p WHERE p.polrelid = c.oid) AS policies,
        ARRAY(SELECT g.tgtype::integer FROM pg_trigger g WHERE g.tgrelid = c.oid AND g.tgfoid = 'sys.refuse_change()'::regprocedure) AS refusal_triggers,
        ARRAY(SELECT r.role || ' ' || p.privilege FROM unnest(${roles}::text[]) AS r(role)
          CROSS JOIN unnest(${FORBIDDEN}::text[]) AS p(privilege) WHERE has_table_privilege(r.role, c.oid, p.privilege)) AS forbidden_privileges,
        ARRAY(SELECT g.role FROM unnest(${groups}::text[]) AS g(role) WHERE has_any_column_privilege(g.role, c.oid, 'UPDATE')) AS update_groups,
        ARRAY(SELECT g.role FROM unnest(${groups}::text[]) AS g(role) WHERE has_any_column_privilege(g.role, c.oid, 'SELECT')
          AND NOT has_any_column_privilege(g.role, c.oid, 'INSERT') AND NOT has_any_column_privilege(g.role, c.oid, 'UPDATE')) AS read_only_groups
        FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = ANY(${schemas}::text[]) AND c.relkind IN ('r', 'p') ORDER BY 1`,
      tableRow,
    );
  });

  const isChange = (table: Table) => table.name.endsWith('_changes');
  const isSystem = (table: Table) => table.name.startsWith('sys.');
  const records = () => tables.filter((table) => !isChange(table) && !isSystem(table));
  const changeTables = () => tables.filter(isChange);
  const isUserData = (table: Table) => table.columns.includes('owner_user_id');
  const hasRefusal = (table: Table, bits: number) => table.refusal_triggers.some((type) => (type & bits) === bits);
  // An append-only table refuses UPDATE for every role and has no change table or update columns (iam-data table.ts)
  const isAppendOnly = (table: Table) => hasRefusal(table, BEFORE | ROW | UPDATE);
  const changing = () => records().filter((table) => !isAppendOnly(table));
  const appendOnly = () => records().filter(isAppendOnly);

  /** The change tables of a record table: `<record>_changes` in its schema, whose `<record>_id` references it. */
  function changesOf(record: Table): Table[] {
    return changeTables().filter((change) => {
      const recordId = `${change.name.slice(change.name.indexOf('.') + 1, -'_changes'.length)}_id`;
      return (
        change.name.startsWith(record.name.slice(0, record.name.indexOf('.') + 1)) &&
        change.foreign_keys.some((key) => key.column === recordId && key.references === record.name)
      );
    });
  }

  const missing = (table: Table, wanted: readonly string[], have: readonly string[]) =>
    wanted.filter((name) => !have.includes(name)).map((name) => `${table.name} ${name}`);

  test('the catalog holds record tables, change tables, and the sys tables migrate() creates (sys.go_live, sys.schema_migrations)', () => {
    expect(records().length).toBeGreaterThan(0);
    expect(changeTables()).toHaveLength(changing().length);
    expect(tables.filter(isSystem).map((table) => table.name)).toEqual(['sys.go_live', 'sys.schema_migrations']);
  });

  test('every table has the five identity columns and an index on created_at', () => {
    expect(tables.flatMap((table) => missing(table, IDENTITY, table.columns))).toEqual([]);
    expect(tables.filter((table) => !table.leading_index_columns.includes('created_at')).map((table) => table.name)).toEqual([]);
  });

  test('every record table that changes has the five updated columns, and every *_by_user_id column references iam.users', () => {
    expect(changing().flatMap((table) => missing(table, UPDATED, table.columns))).toEqual([]);
    const unreferenced = records().flatMap((table) =>
      table.columns
        .filter((column) => column.endsWith('_by_user_id'))
        .filter((column) => !table.foreign_keys.some((key) => key.column === column && key.references === 'iam.users'))
        .map((column) => `${table.name} ${column}`),
    );
    expect(unreferenced).toEqual([]);
  });

  test("the matcher's indexes are exactly the searchable columns, and the code's record tables are the catalog's", () => {
    expect(matched.map((entry) => entry.table).sort()).toEqual(records().map((table) => table.name));
    expect(matched.flatMap((entry) => entry.columns).length).toBeGreaterThan(0);
    // Both ways (ADR 0099): every searchable column has the index, and no other column has one
    const indexed = matched.map((entry) => ({ table: entry.table, columns: [...(tables.find((each) => each.name === entry.table)?.trigram_columns ?? [])].sort() }));
    expect(indexed).toEqual(matched.map((entry) => ({ table: entry.table, columns: [...entry.columns].sort() })));
  });

  test('an append-only table has no change table and no updated columns, and carries its trace with an index', () => {
    expect(appendOnly().filter((table) => changesOf(table).length !== 0).map((table) => table.name)).toEqual([]);
    expect(appendOnly().flatMap((table) => UPDATED.filter((name) => table.columns.includes(name)).map((name) => `${table.name} ${name}`))).toEqual([]);
    expect(appendOnly().filter((table) => !table.leading_index_columns.includes('trace_id')).map((table) => table.name)).toEqual([]);
  });

  test('every record table that changes has one change table, with trace_id and span_id and an index on trace_id', () => {
    expect(changing().filter((table) => changesOf(table).length !== 1).map((table) => table.name)).toEqual([]);
    expect(changeTables().flatMap((table) => missing(table, ['trace_id', 'span_id'], table.columns))).toEqual([]);
    expect(changeTables().filter((table) => !table.leading_index_columns.includes('trace_id')).map((table) => table.name)).toEqual([]);
  });

  test('every user-data table and its change table force row-level security with their policies (#148)', () => {
    const userData = records().filter(isUserData);
    expect(userData.map((table) => table.name)).toEqual(expectedUserData);
    expect(userData.filter((table) => !table.rls || !table.force_rls).map((table) => table.name)).toEqual([]);
    // The policies follow the grants: an insert and audit policy on every table, a read policy, an update policy
    // exactly where a group may update, and the change table's read policy exactly where a group only reads
    expect(userData.flatMap((table) => table.policies.filter((name) => !USER_DATA_POLICIES.includes(name)).map((name) => `${table.name} ${name}`))).toEqual([]);
    expect(userData.flatMap((table) => missing(table, ['insert_own', 'audit_read_every_user'], table.policies))).toEqual([]);
    expect(userData.filter((table) => !table.policies.some((name) => name.startsWith('read_accessible_'))).map((table) => table.name)).toEqual([]);
    const updatable = (table: Table) => table.update_groups.length > 0;
    expect(userData.filter((table) => updatable(table) !== table.policies.includes('update_accessible')).map((table) => table.name)).toEqual([]);
    const readsOnly = (table: Table) => table.read_only_groups.some((group) => group !== AUDIT_READER);
    const changeReads = userData.flatMap((table) =>
      changesOf(table)
        .filter((change) => readsOnly(table) !== change.policies.includes('read_accessible_changes'))
        .map((change) => change.name),
    );
    expect(changeReads).toEqual([]);
    // The change table forces row-level security too: the owner's trigger writes it, through history_insert only
    const userChanges = userData.flatMap(changesOf);
    expect(userChanges.filter((change) => !change.rls || !change.force_rls).map((change) => change.name)).toEqual([]);
    expect(userChanges.flatMap((change) => change.policies.filter((name) => !CHANGE_POLICIES.includes(name)).map((name) => `${change.name} ${name}`))).toEqual([]);
    expect(userChanges.flatMap((change) => missing(change, ['audit_read_every_user', 'history_insert'], change.policies))).toEqual([]);
  });

  test('a reference or system record table, and its change table, neither enables row-level security nor has a policy (#148)', () => {
    const userData = records().filter(isUserData);
    const userChanges = new Set(userData.flatMap(changesOf));
    const others = [...records().filter((table) => !isUserData(table)), ...changeTables().filter((change) => !userChanges.has(change))];
    expect(others.length).toBeGreaterThan(0);
    expect(others.filter((table) => table.rls || table.force_rls || table.policies.length > 0).map((table) => table.name)).toEqual([]);
  });

  test('no group role holds DELETE, TRUNCATE, REFERENCES, or TRIGGER on any table', () => {
    expect(tables.flatMap((table) => table.forbidden_privileges.map((held) => `${table.name}: ${held}`))).toEqual([]);
  });

  test('every table has a BEFORE DELETE row trigger and a BEFORE TRUNCATE trigger that refuse, and every change and sys table a BEFORE UPDATE one (critique R7-C2, #148)', () => {
    expect(tables.filter((table) => !hasRefusal(table, BEFORE | ROW | DELETE)).map((table) => table.name)).toEqual([]);
    expect(tables.filter((table) => !hasRefusal(table, BEFORE | TRUNCATE)).map((table) => table.name)).toEqual([]);
    expect([...changeTables(), ...tables.filter(isSystem)].filter((table) => !hasRefusal(table, BEFORE | ROW | UPDATE)).map((table) => table.name)).toEqual([]);
  });
}
