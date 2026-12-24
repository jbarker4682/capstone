import { getTableColumns, sql } from 'drizzle-orm';
import { bigint, check, getTableConfig, index, jsonb, text, uuid, type PgColumn, type PgTable } from 'drizzle-orm/pg-core';
import { AUDIT_READER } from 'platform-shared-postgres';
import { auditAction, type AuditAction } from 'runtime-agnostic-shared-data-contracts';
import { forceRls, refusal, tableSelect, targetOf, triggerObject, type HelperObject } from './helper-objects.ts';
import { recordName } from './names.ts';
import { changePolicies, changeReaders } from './policies.ts';
import { columnRoles } from './roles.ts';
import { findRecord, identityColumns, tableRecord, type TableRecord } from './table.ts';

// Every name here passed the helpers' name patterns ([a-z][a-z0-9_]*), so quoting never needs escaping
function quote(name: string): string {
  return `"${name}"`;
}

function primaryColumn(table: PgTable, record: TableRecord): PgColumn {
  const column = getTableColumns(table)[record.primaryKey];
  if (column === undefined) {throw new TypeError(`${record.domain.name}.${record.name}: no primary-key column`);}
  return column;
}

function recordIdColumn(name: string, column: PgColumn) {
  switch (column.getSQLType()) {
    case 'bigint':
      return bigint(name, { mode: 'bigint' })
        .notNull()
        .references(() => column);
    case 'uuid':
      return uuid(name)
        .notNull()
        .references(() => column);
    case 'text':
      return text(name)
        .notNull()
        .references(() => column);
    default:
      throw new TypeError(`a ${column.getSQLType()} primary key cannot have a change table; use bigint, uuid, or text`);
  }
}

/** The users table's id a user-data record's `owner_user_id` references, which its change rows reference too. */
function ownerColumn(table: PgTable): PgColumn {
  for (const key of getTableConfig(table).foreignKeys) {
    const reference = key.reference();
    const [column] = reference.columns;
    const [target] = reference.foreignColumns;
    if (column?.name === 'owner_user_id' && target !== undefined) {return target;}
  }
  throw new TypeError('a user-data table has no owner_user_id foreign key');
}

interface Names {
  readonly record: string;
  readonly changes: string;
  /** `<record>_id`, the record column of change rows. */
  readonly recordId: string;
}

function names(record: TableRecord): Names {
  const singular = recordName(record.name);
  return { record: singular, changes: `${singular}_changes`, recordId: `${singular}_id` };
}

// One vocabulary for change kinds and audit actions, so the audit export maps neither
const KINDS = auditAction.options.map((kind) => `'${kind}'`).join(', ');

function changeChecks(name: string) {
  return [
    check(`${name}_kind_check`, sql.raw(`kind IN (${KINDS})`)),
    check(`${name}_trace_id_check`, sql.raw("trace_id ~ '^[0-9a-f]{32}$'")),
    check(`${name}_span_id_check`, sql.raw("span_id ~ '^[0-9a-f]{16}$'")),
  ];
}

// Builders are mutable and belong to one table, so each change table gets new ones
function eventColumns() {
  return {
    kind: text('kind').notNull(),
    before: jsonb('before'),
    after: jsonb('after').notNull(),
    traceId: text('trace_id').notNull(),
    spanId: text('span_id'),
  };
}

const id = () => bigint('id', { mode: 'bigint' }).primaryKey().generatedAlwaysAsIdentity();

// Policies imply ENABLE ROW LEVEL SECURITY in drizzle-kit's output; FORCE is helper SQL
function ownedChanges(table: PgTable, record: TableRecord) {
  const n = names(record);
  const columns = {
    id: id(),
    recordId: recordIdColumn(n.recordId, primaryColumn(table, record)),
    // Read when drizzle-kit runs, so the users table may be defined after the record table
    ownerUserId: uuid('owner_user_id')
      .notNull()
      .references(() => ownerColumn(table)),
    ...eventColumns(),
    ...identityColumns(record.domain),
  };
  return record.domain.schema.table(n.changes, columns, (t) => [
    index(`${n.changes}_created_at_idx`).on(t.createdAt),
    index(`${n.changes}_${n.recordId}_idx`).on(t.recordId),
    index(`${n.changes}_trace_id_idx`).on(t.traceId),
    ...changeChecks(n.changes),
    ...changePolicies(record.grants),
  ]);
}

function sharedChanges(table: PgTable, record: TableRecord) {
  const n = names(record);
  const columns = {
    id: id(),
    recordId: recordIdColumn(n.recordId, primaryColumn(table, record)),
    ...eventColumns(),
    ...identityColumns(record.domain),
  };
  return record.domain.schema.table(n.changes, columns, (t) => [
    index(`${n.changes}_created_at_idx`).on(t.createdAt),
    index(`${n.changes}_${n.recordId}_idx`).on(t.recordId),
    index(`${n.changes}_trace_id_idx`).on(t.traceId),
    ...changeChecks(n.changes),
  ]);
}

type OwnedChanges = ReturnType<typeof ownedChanges>;
type SharedChanges = ReturnType<typeof sharedChanges>;

const changeTables = new WeakMap<PgTable, OwnedChanges | SharedChanges>();
/** Change table → its record table, which tells change tables from record tables. */
const changeRecords = new WeakMap<PgTable, PgTable>();

/**
 * A record table's change table, `<record>_changes` (data-model.md "Change tables"): the append-only history of its
 * rows, each event with its trace. Domains export it from their schema entry, so drizzle-kit creates it; a
 * user-data record's change table has the row owner, typed only for user data.
 */
export function changesOf(table: PgTable & { readonly ownerUserId: PgColumn }): OwnedChanges;
export function changesOf(table: PgTable): SharedChanges;
export function changesOf(table: PgTable): OwnedChanges | SharedChanges {
  const known = changeTables.get(table);
  if (known !== undefined) {return known;}
  const record = tableRecord(table);
  if (record.appendOnly) {throw new TypeError(`${record.domain.name}.${record.name}: an appendOnly table has no change table`);}
  const built = record.kind === 'user-data' ? ownedChanges(table, record) : sharedChanges(table, record);
  changeTables.set(table, built);
  changeRecords.set(built, table);
  return built;
}

/**
 * Whether the table's rows keep a history: `changesOf` made its change table, as a domain's schema entry does when it
 * exports it (`datasetMetadata`'s `history`).
 */
export function hasChangeTable(table: PgTable): boolean {
  return changeTables.has(table);
}

/**
 * The tables a schema entry must export with this one, which tools-schema checks: a record table's change table. An
 * append-only table has none, since its rows never change.
 */
export function requiredTables(table: PgTable): readonly PgTable[] {
  return changeRecords.has(table) || findRecord(table)?.appendOnly === true ? [] : [changesOf(table)];
}

/** Whether a table was made with `table()` and `appendOnly: true`. */
export function isAppendOnly(table: PgTable): boolean {
  return findRecord(table)?.appendOnly === true;
}

export function isChangeTable(table: PgTable): boolean {
  return changeRecords.has(table);
}

/** The record table a change table records; throws for any other table. */
export function recordTableOf(changes: PgTable): PgTable {
  const table = changeRecords.get(changes);
  if (table === undefined) {throw new TypeError('the table was not made with the schema helpers changesOf()');}
  return table;
}

/** Every column of the row as text (or null), so no value passes through a number (audit values, T038). */
function image(table: PgTable, row: 'NEW' | 'OLD'): string {
  const pairs = Object.values(getTableColumns(table)).map((column) => `'${column.name}', ${row}.${quote(column.name)}::text`);
  return `jsonb_build_object(${pairs.join(', ')})`;
}

type Event = 'created' | 'updated' | 'deleted';

// Inside SECURITY DEFINER, current_user is the function's owner, but the role setting still names the group the caller
// acts as (a login's default role, or the unit of work's SET LOCAL ROLE); a login acting as itself, as the migrator
// does, has role none, so the login is recorded (ADR 0070)
const ACTING_ROLE = "coalesce(nullif(current_setting('role'), 'none'), session_user)";

function actor(prefix: Event, row = 'NEW'): string {
  return `${row}.${prefix}_at, ${row}.${prefix}_by_user_id, ${row}.${prefix}_by_app_id, ${row}.${prefix}_by_app_version, ${ACTING_ROLE}`;
}

/** The listed columns of a row as one row value, so one comparison tells whether any of them changed. */
export function rowOf(row: 'NEW' | 'OLD', names: readonly string[]): string {
  return `(${names.map((name) => `${row}.${quote(name)}`).join(', ')})`;
}

const IDENTITY_NAMES = ['created_at', 'created_by_user_id', 'created_by_app_id', 'created_by_app_version', 'created_by_db_role'];

/**
 * The columns an update may never change: the keys (primary key, row owner) and the identity columns; and the
 * dimension and measure columns, whose change is an update (data-model.md "Column roles").
 */
export function updateColumns(table: PgTable): { readonly protectedNames: string[]; readonly dataNames: string[] } {
  const roles = columnRoles(table);
  const keys = roles.filter((info) => info.role === 'key').map((info) => info.column.name);
  const dataNames = roles.filter((info) => info.role === 'dimension' || info.role === 'measure').map((info) => info.column.name);
  return { protectedNames: [...keys, ...IDENTITY_NAMES], dataNames };
}

const ACTOR_COLUMNS = 'created_at, created_by_user_id, created_by_app_id, created_by_app_version, created_by_db_role';

// SECURITY DEFINER so the trigger, owned by the migrator, can write tables no caller can; the empty-string guard
// covers a custom setting that a pooled connection reset to '' instead of leaving unset
function definer(fn: string, body: string): string {
  return `CREATE OR REPLACE FUNCTION ${fn}() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
${body}
  RETURN NULL;
END
$$;`;
}

const TRACE = "current_setting('ctx.trace_id'), NULLIF(current_setting('ctx.span_id', true), '')";

/**
 * The SECURITY DEFINER trigger function that writes a record table's change rows, each with the event's trace
 * (data-model.md "Change tables"), and its trigger. The change table itself is a Drizzle object (`changesOf`) with
 * its own helper objects.
 */
export function recordChangeObjects(table: PgTable): HelperObject[] {
  const record = tableRecord(table);
  const n = names(record);
  const schema = quote(record.domain.name);
  const q = (name: string) => `${schema}.${quote(name)}`;
  const owned = record.kind === 'user-data';
  const pk = primaryColumn(table, record);

  const ownerValue = owned ? 'NEW.owner_user_id, ' : '';
  const ownerColumnName = owned ? 'owner_user_id, ' : '';
  const insertChange = (kind: AuditAction, before: string, who: Event) =>
    `INSERT INTO ${q(n.changes)} (${quote(n.recordId)}, ${ownerColumnName}kind, before, after, trace_id, span_id, ${ACTOR_COLUMNS})
      VALUES (NEW.${quote(pk.name)}, ${ownerValue}'${kind}', ${before}, ${image(table, 'NEW')}, ${TRACE}, ${actor(who)});`;
  const softDeleted = 'OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL';
  // A change to a key or identity column is refused, so no change goes unrecorded or rewrites who created a row
  const { protectedNames, dataNames } = updateColumns(table);
  const refuseProtected = `RAISE EXCEPTION 'changing a key or identity column of %.% is refused', TG_TABLE_SCHEMA, TG_TABLE_NAME
      USING ERRCODE = 'feature_not_supported';`;
  const softDeleteBranch = record.softDelete
    ? `
  ELSIF ${softDeleted} THEN
    ${insertChange('soft_deleted', image(table, 'OLD'), 'deleted')}`
    : '';
  const updateBranch =
    dataNames.length === 0
      ? ''
      : `
  ELSIF ${rowOf('NEW', dataNames)} IS DISTINCT FROM ${rowOf('OLD', dataNames)} THEN
    ${insertChange('updated', image(table, 'OLD'), 'updated')}`;

  const fn = `${n.record}_record_change`;
  const target = targetOf(record.domain.name, record.name);
  // The protected check comes before the soft delete, so a soft delete cannot carry an identity change with it
  const body = `  IF TG_OP = 'INSERT' THEN
    ${insertChange('created', 'NULL', 'created')}
  ELSIF ${rowOf('NEW', protectedNames)} IS DISTINCT FROM ${rowOf('OLD', protectedNames)} THEN
    ${refuseProtected}${softDeleteBranch}${updateBranch}
  END IF;`;
  return [
    { key: { kind: 'function', schema: record.domain.name, name: fn }, sql: definer(q(fn), body) },
    triggerObject(target, 'record_change', `CREATE OR REPLACE TRIGGER record_change AFTER INSERT OR UPDATE ON ${target.qualified} FOR EACH ROW EXECUTE FUNCTION ${q(fn)}();`),
  ];
}

/**
 * The objects the schema builder cannot express for a change table: append-only refusal, FORCE row-level security for
 * a user-data record's changes, and SELECT for `audit_rdr_grp` and, for user data, the roles that only read the record
 * table (contracts/roles.md).
 */
export function changeTableObjects(changes: PgTable): HelperObject[] {
  const table = changeRecords.get(changes);
  if (table === undefined) {throw new TypeError('the table was not made with the schema helpers changesOf()');}
  const record = tableRecord(table);
  const target = targetOf(record.domain.name, names(record).changes);
  const objects = [
    refusal(target, 'refuse_change', 'BEFORE UPDATE OR DELETE', 'ROW'),
    refusal(target, 'refuse_truncate', 'BEFORE TRUNCATE', 'STATEMENT'),
  ];
  // drizzle-kit writes ENABLE with the policies; FORCE makes them apply to the table owner, which runs the trigger
  if (record.kind === 'user-data') {objects.push(forceRls(target));}
  objects.push(tableSelect(target, AUDIT_READER));
  // The roles read_accessible_changes names read their own records' changes
  if (record.kind === 'user-data') {
    for (const role of changeReaders(record.grants)) {objects.push(tableSelect(target, role));}
  }
  return objects;
}
