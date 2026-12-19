import { getTableColumns, is, sql, type BuildColumns } from 'drizzle-orm';
import {
  check,
  ExtraConfigColumn,
  index,
  text,
  timestamp,
  unique,
  uuid,
  type PgColumn,
  type PgColumnBuilderBase,
  type PgTable,
  type PgTableWithColumns,
} from 'drizzle-orm/pg-core';
import { auditMessageKeys } from './audit-messages.ts';
import { optionsOf, type ColumnOptions } from './column.ts';
import type { Domain } from './domain.ts';
import { rolesWhere, type Grants } from './grants.ts';
import { matchColumns, matcher } from './matcher.ts';
import { recordName } from './names.ts';
import { ownerPolicies } from './policies.ts';
import { registerAction, setRecord, tableRecord, type ActionDeclaration, type LookupRow, type TableKind } from './records.ts';
import { columnType, writableColumns } from './roles.ts';
import { ruleCheck } from './rules.ts';

export { findRecord, tableRecord, type LookupRow, type TableKind, type TableRecord } from './records.ts';

export type Builders = Record<string, PgColumnBuilderBase>;

/**
 * The Drizzle table `table()` returns, the shape drizzle-orm's `PgTableFn` declares. Named, so the emitted
 * declaration refers to drizzle-orm's types instead of copying `BuildColumns`' body, whose type parameters are out of
 * scope there: other projects then read every column as any dialect's.
 */
export type DomainTable<TName extends string, TColumns extends Builders> = PgTableWithColumns<{
  name: TName;
  schema: string;
  columns: BuildColumns<TName, TColumns, 'pg'>;
  dialect: 'pg';
}>;

/** One multi-column index: column keys in index order, at least one. */
export type IndexKeys<TKey extends string> = readonly [TKey, ...TKey[]];

type DomainKey<TColumns extends Builders> = Extract<keyof TColumns, string> | 'createdAt';

export interface BaseOptions<TColumns extends Builders, TKey extends string> {
  readonly softDelete?: boolean;
  readonly grants: Grants;
  readonly columns: TColumns;
  /** Indexes beyond the ones the helpers add, each named `<table>_<columns>_idx` (contracts/schema-dsl.md). */
  readonly indexes?: readonly IndexKeys<TKey>[];
  /** Unique keys over one or more columns, each named `<table>_<columns>_key`. */
  readonly unique?: readonly IndexKeys<TKey>[];
  /** The named writes the unit of work runs on this table, each under the one group granted `insert` (ADR 0070). */
  readonly actions?: readonly ActionDeclaration[];
}

/** A user-data table names the users table its rows belong to, so a table without a row owner does not compile. */
export interface UserDataOptions<TColumns extends Builders>
  extends BaseOptions<TColumns, DomainKey<TColumns> | 'ownerUserId'> {
  readonly kind: 'user-data';
  /** The users table's id, e.g. `() => users.id`; `owner_user_id` references it. */
  readonly owner: () => PgColumn;
  /**
   * Rows are only inserted, never updated or deleted, by any role (spec 012 data-model.md: AI-interaction records).
   * Such a table has no update columns and no change table: each row is its own audit record, so it must declare a
   * `traceId` column; the audit export reads the rows themselves.
   */
  readonly appendOnly?: boolean;
}

export interface SharedOptions<TColumns extends Builders> extends BaseOptions<TColumns, DomainKey<TColumns>> {
  readonly kind: 'system';
  /** The column a reference to this table shows, e.g. `() => userProfiles.displayName` (contracts/schema-dsl.md). */
  readonly value?: () => PgColumn;
  /** The table every `*_by_user_id` column of this domain, and of the domains that depend on it, references. */
  readonly users?: true;
}

export type TableOptions<TColumns extends Builders> = UserDataOptions<TColumns> | SharedOptions<TColumns>;

/** A built column by its key. */
export function columnByKey(table: PgTable, key: string): PgColumn {
  const column = getTableColumns(table)[key];
  if (column === undefined) {throw new TypeError(`no column ${key} in table`);}
  return column;
}

/** What generic operations need about a record table (contracts/schema-dsl.md). */
export function recordInfo(table: PgTable): { readonly primaryKey: PgColumn; readonly softDelete: boolean } {
  const record = tableRecord(table);
  return { primaryKey: columnByKey(table, record.primaryKey), softDelete: record.softDelete };
}

/** Each domain's users table, by domain name: the one a system table marks with `users: true`. */
const usersTables = new Map<string, PgTable>();

/**
 * The users id every `*_by_user_id` column references: the users table of the domain itself or of a domain it
 * depends on (`fin` → `iam.users`). Looked up when drizzle-kit or a reader resolves the foreign key, after every
 * schema module has loaded, because the helpers cannot import a domain's tables without an import cycle.
 */
function usersId(domain: Domain): PgColumn {
  for (const name of [domain.name, ...domain.dependsOn]) {
    const users = usersTables.get(name);
    if (users !== undefined) {return recordInfo(users).primaryKey;}
  }
  throw new TypeError(`${domain.name}: no users table (a system table with users: true) in this domain or one it depends on`);
}

const TABLE_NAME = /^[a-z][a-z0-9_]*$/;
const ROLE_NAME = /^[a-z][a-z0-9_]*$/;

// Builders are mutable and belong to one table, so each table gets new ones
export function identityColumns(domain: Domain) {
  return {
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    createdByUserId: uuid('created_by_user_id')
      .notNull()
      .default(sql`current_setting('ctx.user_id')::uuid`)
      .references(() => usersId(domain)),
    createdByAppId: text('created_by_app_id').notNull().default(sql`current_setting('ctx.app_id')`),
    createdByAppVersion: text('created_by_app_version').notNull().default(sql`current_setting('ctx.app_version')`),
    createdByDbRole: text('created_by_db_role').notNull().default(sql`current_user`),
  };
}

/** Null until the first update, then set together by the update trigger (data-model.md). */
function updatedColumns(domain: Domain) {
  return {
    updatedAt: timestamp('updated_at', { withTimezone: true }),
    updatedByUserId: uuid('updated_by_user_id').references(() => usersId(domain)),
    updatedByAppId: text('updated_by_app_id'),
    updatedByAppVersion: text('updated_by_app_version'),
    updatedByDbRole: text('updated_by_db_role'),
  };
}

function softDeleteColumns(domain: Domain) {
  return {
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    deletedByUserId: uuid('deleted_by_user_id').references(() => usersId(domain)),
    deletedByAppId: text('deleted_by_app_id'),
    deletedByAppVersion: text('deleted_by_app_version'),
    deletedByDbRole: text('deleted_by_db_role'),
  };
}

function ownerColumns(owner: () => PgColumn) {
  return {
    ownerUserId: uuid('owner_user_id')
      .notNull()
      .default(sql`current_setting('ctx.user_id')::uuid`)
      .references(owner),
  };
}

type IdentityColumns = ReturnType<typeof identityColumns>;
type UpdatedColumns = ReturnType<typeof updatedColumns>;
type SoftDeleteColumns = ReturnType<typeof softDeleteColumns>;
type OwnerColumns = ReturnType<typeof ownerColumns>;

// Typed against the helpers' own column keys, so a renamed column fails to compile here
const ADDED_KEYS: ReadonlySet<string> = new Set<keyof (IdentityColumns & UpdatedColumns & SoftDeleteColumns & OwnerColumns)>([
  'createdAt',
  'createdByUserId',
  'createdByAppId',
  'createdByAppVersion',
  'createdByDbRole',
  'updatedAt',
  'updatedByUserId',
  'updatedByAppId',
  'updatedByAppVersion',
  'updatedByDbRole',
  'deletedAt',
  'deletedByUserId',
  'deletedByAppId',
  'deletedByAppVersion',
  'deletedByDbRole',
  'ownerUserId',
]);

const AUDIT = auditMessageKeys.Data.Audit;

// The shared label key of each audit column the helpers add, by the helpers' own column keys, so a renamed column fails
// to compile here; the helpers' other columns are keys or internal, never shown, so they have none (#328)
const AUDIT_MESSAGE_KEYS = {
  createdAt: AUDIT.CreatedAt,
  createdByUserId: AUDIT.CreatedByUserId,
  updatedAt: AUDIT.UpdatedAt,
  updatedByUserId: AUDIT.UpdatedByUserId,
  deletedAt: AUDIT.DeletedAt,
  deletedByUserId: AUDIT.DeletedByUserId,
} satisfies Partial<Record<keyof (IdentityColumns & UpdatedColumns & SoftDeleteColumns), string>>;

/**
 * Each column's label message key, set as the helpers define the table (#328): a domain column's is
 * `data.<table>.<column>`, and an audit column the helpers added gets the shared `data.audit.<column>`. The metadata
 * copies it, so no code picks a key by a column's name or role when it reads one.
 */
function messageKeysOf(table: PgTable, name: string, columns: Builders): Record<string, string> {
  const built = getTableColumns(table);
  const audit = Object.entries(AUDIT_MESSAGE_KEYS).filter(([key]) => Object.hasOwn(built, key));
  const own = Object.keys(columns).map((key): [string, string] => [key, `data.${name}.${key}`]);
  return Object.fromEntries([...audit, ...own]);
}

function checkOptions(domain: Domain, name: string, options: BaseOptions<Builders, string>): void {
  if (!TABLE_NAME.test(name)) {throw new TypeError(`table name ${name} must match ^[a-z][a-z0-9_]*$`);}
  // History table names come from the singular record name, so refuse a name that has none before anything is built
  recordName(name);
  for (const key of Object.keys(options.columns)) {
    if (ADDED_KEYS.has(key)) {throw new TypeError(`${domain.name}.${name}: column ${key} is added by the helpers`);}
  }
  for (const [role, privileges] of Object.entries(options.grants)) {
    if (!ROLE_NAME.test(role)) {throw new TypeError(`${domain.name}.${name}: role ${role} must match ^[a-z][a-z0-9_]*$`);}
    for (const privilege of privileges) {
      if (privilege === 'soft-delete' && options.softDelete !== true) {
        throw new TypeError(`${domain.name}.${name}: ${role} is granted soft-delete on a table without softDelete`);
      }
    }
  }
}

/**
 * An append-only table is never changed, so it cannot grant updates, and carries its own trace. softDelete with
 * appendOnly matches no overload of table(), so the compiler refuses it.
 */
function checkAppendOnly<TColumns extends Builders>(domain: Domain, name: string, options: UserDataOptions<TColumns>): void {
  for (const [role, privileges] of Object.entries(options.grants)) {
    if (privileges.includes('update')) {throw new TypeError(`${domain.name}.${name}: ${role} is granted update on an appendOnly table`);}
  }
  if (!('traceId' in options.columns)) {throw new TypeError(`${domain.name}.${name}: an appendOnly table needs a traceId column`);}
}

const INTEGER_TYPES: ReadonlySet<string> = new Set(['smallint', 'integer', 'bigint']);

/** `minValue` and `maxValue` bound numbers; on any other column they are a mistake in the schema, refused when it loads. */
function checkValueBounds(table: PgTable, domain: Domain, name: string, columns: Readonly<Record<string, ColumnOptions>>): void {
  for (const [key, options] of Object.entries(columns)) {
    if (options.rules?.minValue === undefined && options.rules?.maxValue === undefined) {continue;}
    const type = columnByKey(table, key).getSQLType();
    if (!INTEGER_TYPES.has(type) && !type.startsWith('numeric')) {
      throw new TypeError(`${domain.name}.${name}: column ${key} is ${type}; minValue and maxValue apply only to number columns`);
    }
  }
}

interface RecordExtras {
  readonly valueColumn?: (() => PgColumn) | undefined;
  readonly lookupRows?: readonly LookupRow[];
  readonly users?: boolean;
  readonly appendOnly?: boolean;
}

function register<T extends PgTable>(
  table: T,
  domain: Domain,
  name: string,
  kind: TableKind,
  options: BaseOptions<Builders, string>,
  extras: RecordExtras = {},
): T {
  const columns = Object.fromEntries(Object.entries(options.columns).map(([key, builder]) => [key, optionsOf(builder)]));
  checkValueBounds(table, domain, name, columns);
  const keys =Object.entries(getTableColumns(table))
    .filter(([key, column]) => column.primary && key in options.columns)
    .map(([key]) => key);
  const [primaryKey] = keys;
  // Change rows reference the record by one column
  if (primaryKey === undefined || keys.length > 1) {throw new TypeError(`${domain.name}.${name}: needs exactly one primary-key column`);}
  setRecord(table, {
    domain,
    name,
    kind,
    softDelete: options.softDelete === true,
    appendOnly: extras.appendOnly === true,
    grants: options.grants,
    primaryKey,
    columns,
    messageKeys: messageKeysOf(table, name, options.columns),
    valueColumn: extras.valueColumn,
    lookupRows: extras.lookupRows,
  });
  if (extras.users === true) {
    if (usersTables.has(domain.name)) {throw new TypeError(`${domain.name}.${name}: the domain already has a users table`);}
    usersTables.set(domain.name, table);
  }
  registerActions(table, domain, name, options.actions ?? []);
  return table;
}

/**
 * Each action runs under the one group the grants let insert, so the unit of work never has to choose between two. A
 * rule belongs to a `create` action and names one of its writable `date` columns, since `maxDate` is the only kind; a
 * `system-create` action writes server values, which no rule checks.
 */
function registerActions(table: PgTable, domain: Domain, name: string, declared: readonly ActionDeclaration[]): void {
  if (declared.length === 0) {return;}
  const inserting = rolesWhere(tableRecord(table).grants, (privileges) => privileges.includes('insert'));
  const [group] = inserting;
  if (group === undefined || inserting.length > 1) {
    throw new TypeError(`${domain.name}.${name}: an action needs exactly one group granted insert, found ${inserting.length}`);
  }
  for (const action of declared) {
    const rules = action.rules ?? [];
    if (rules.length > 0 && action.kind !== 'create') {
      throw new TypeError(`${domain.name}.${name}: ${action.name} is a ${action.kind} action, which takes no rules`);
    }
    // Read only for a ruled action: a reference resolves its table lazily, which may not be defined yet otherwise
    const writable = new Map<string, PgColumn>(rules.length === 0 ? [] : writableColumns(table).map((info) => [info.key, info.column]));
    for (const rule of rules) {
      const column = writable.get(rule.field);
      if (column === undefined || columnType(column) !== 'date') {
        throw new TypeError(`${domain.name}.${name}: ${action.name}'s ${rule.kind} rule names ${rule.field}, which is not a writable date column`);
      }
    }
    registerAction({ name: action.name, kind: action.kind, rules, table, group });
  }
}

/** The built column for a key, from the extra-config callback's columns, which carry the names the domain gave. */
function builtColumn(name: string, built: object, key: string): ExtraConfigColumn {
  const column: unknown = new Map(Object.entries(built)).get(key);
  if (!is(column, ExtraConfigColumn)) {throw new TypeError(`${name}: ${key} is not a column of the table`);}
  return column;
}

/**
 * The CHECK constraints from each column's rules, named `<table>_<column>_check`. Drizzle calls the extra config
 * with the built columns by key, which carry the names the domain gave its builders (`text('category_id')`).
 */
function ruleChecks(name: string, columns: Builders, built: object) {
  return Object.entries(columns).flatMap(([key, builder]) => {
    const column = builtColumn(name, built, key);
    const expression = ruleCheck(column.name, optionsOf(builder).rules);
    return expression === undefined ? [] : [check(`${name}_${column.name}_check`, sql.raw(expression))];
  });
}

/** The table's `indexes` option, from the built columns by key, so a helper-added column (`ownerUserId`) can be listed. */
function extraIndexes(name: string, indexes: readonly IndexKeys<string>[] | undefined, built: object) {
  return (indexes ?? []).map((keys) => {
    const [first, ...rest] = keys.map((key) => builtColumn(name, built, key));
    if (first === undefined) {throw new TypeError(`${name}: an index needs at least one column`);}
    return index(`${name}_${[first, ...rest].map((column) => column.name).join('_')}_idx`).on(first, ...rest);
  });
}

/** The table's `unique` option, from the built columns by key, named `<table>_<columns>_key`. */
function extraUniques(name: string, keys: readonly IndexKeys<string>[] | undefined, built: object) {
  return (keys ?? []).map((names) => {
    const columns = names.map((key) => builtColumn(name, built, key));
    const [first, ...rest] = columns;
    if (first === undefined) {throw new TypeError(`${name}: a unique key needs at least one column`);}
    return unique(`${name}_${columns.map((column) => column.name).join('_')}_key`).on(first, ...rest);
  });
}

/** The table a create function is building, set once drizzle has built it, for its lazily read extra config. */
interface Building {
  table?: PgTable;
}

// Choosing the matched columns reads the table's foreign keys through getTableConfig, which calls the same extra
// config again; that inner call needs only the foreign keys, so it gets no search indexes and the recursion ends
const choosingColumns = new WeakSet<PgTable>();

/**
 * The matcher's index on each column `like` filters (ADR 0049), written by drizzle-kit like any index, so it follows
 * its column's changes (issue #140). Chosen by `matchColumns` from the columns marked `searchable` (ADR 0099), the
 * mark the metadata offers `like` on, so the two never differ. Drizzle reads the extra config only when a table's
 * config is asked for, after table() returned.
 */
function searchIndexes(name: string, building: Building, built: object) {
  const { table } = building;
  if (table === undefined) {throw new TypeError(`${name}: its extra config was read before the table was built`);}
  if (choosingColumns.has(table)) {return [];}
  choosingColumns.add(table);
  try {
    const byName = new Map(Object.keys(built).map((key) => [builtColumn(name, built, key).name, key]));
    return matchColumns(table).map((column) => {
      const key = byName.get(column.name);
      if (key === undefined) {throw new TypeError(`${name}: no built column ${column.name}`);}
      return matcher.index(name, builtColumn(name, built, key));
    });
  } finally {
    choosingColumns.delete(table);
  }
}

/** The five `<prefix>_*` columns are set together or not at all. */
function allOrNone(prefix: 'updated' | 'deleted'): string {
  return ['user_id', 'app_id', 'app_version', 'db_role']
    .map((suffix) => `(${prefix}_at IS NULL) = (${prefix}_by_${suffix} IS NULL)`)
    .join(' AND ');
}

function createPlain<TName extends string, TColumns extends Builders>(
  domain: Domain,
  name: TName,
  options: BaseOptions<TColumns, DomainKey<TColumns>>,
): DomainTable<TName, TColumns & IdentityColumns & UpdatedColumns> {
  const building: Building = {};
  const created = domain.schema.table(name, { ...options.columns, ...identityColumns(domain), ...updatedColumns(domain) }, (t) => [
    index(`${name}_created_at_idx`).on(t.createdAt),
    ...extraIndexes(name, options.indexes, t),
    ...extraUniques(name, options.unique, t),
    ...searchIndexes(name, building, t),
    check(`${name}_updated_all_or_none`, sql.raw(allOrNone('updated'))),
    ...ruleChecks(name, options.columns, t),
  ]);
  building.table = created;
  return created;
}

/** `uniqueKey` names a column whose values must be unique, as a lookup's value column. */
function createSoftDelete<TName extends string, TColumns extends Builders>(
  domain: Domain,
  name: TName,
  options: BaseOptions<TColumns, DomainKey<TColumns>>,
  uniqueKey?: string,
): DomainTable<TName, TColumns & IdentityColumns & UpdatedColumns & SoftDeleteColumns> {
  const columns = { ...options.columns, ...identityColumns(domain), ...updatedColumns(domain), ...softDeleteColumns(domain) };
  const building: Building = {};
  const created = domain.schema.table(name, columns, (t) => {
    const uniqueColumn = uniqueKey === undefined ? undefined : builtColumn(name, t, uniqueKey);
    return [
      index(`${name}_created_at_idx`).on(t.createdAt),
      ...extraIndexes(name, options.indexes, t),
      ...extraUniques(name, options.unique, t),
      ...searchIndexes(name, building, t),
      check(`${name}_updated_all_or_none`, sql.raw(allOrNone('updated'))),
      check(`${name}_deleted_all_or_none`, sql.raw(allOrNone('deleted'))),
      ...ruleChecks(name, options.columns, t),
      ...(uniqueColumn === undefined ? [] : [unique(`${name}_${uniqueColumn.name}_key`).on(uniqueColumn)]),
    ];
  });
  building.table = created;
  return created;
}

// Policies imply ENABLE ROW LEVEL SECURITY in drizzle-kit's output; FORCE is helper SQL
function createOwned<TName extends string, TColumns extends Builders>(
  domain: Domain,
  name: TName,
  options: UserDataOptions<TColumns>,
): DomainTable<TName, TColumns & IdentityColumns & UpdatedColumns & OwnerColumns> {
  const columns = { ...options.columns, ...identityColumns(domain), ...updatedColumns(domain), ...ownerColumns(options.owner) };
  const building: Building = {};
  const created = domain.schema.table(name, columns, (t) => [
    index(`${name}_created_at_idx`).on(t.createdAt),
    index(`${name}_owner_user_id_idx`).on(t.ownerUserId),
    ...extraIndexes(name, options.indexes, t),
    ...extraUniques(name, options.unique, t),
    ...searchIndexes(name, building, t),
    check(`${name}_updated_all_or_none`, sql.raw(allOrNone('updated'))),
    ...ruleChecks(name, options.columns, t),
    ...ownerPolicies(options.grants, false),
  ]);
  building.table = created;
  return created;
}

function createOwnedSoftDelete<TName extends string, TColumns extends Builders>(
  domain: Domain,
  name: TName,
  options: UserDataOptions<TColumns>,
): DomainTable<TName, TColumns & IdentityColumns & UpdatedColumns & SoftDeleteColumns & OwnerColumns> {
  const columns = {
    ...options.columns,
    ...identityColumns(domain),
    ...updatedColumns(domain),
    ...softDeleteColumns(domain),
    ...ownerColumns(options.owner),
  };
  const building: Building = {};
  const created = domain.schema.table(name, columns, (t) => [
    index(`${name}_created_at_idx`).on(t.createdAt),
    index(`${name}_owner_user_id_idx`).on(t.ownerUserId),
    ...extraIndexes(name, options.indexes, t),
    ...extraUniques(name, options.unique, t),
    ...searchIndexes(name, building, t),
    check(`${name}_updated_all_or_none`, sql.raw(allOrNone('updated'))),
    check(`${name}_deleted_all_or_none`, sql.raw(allOrNone('deleted'))),
    ...ruleChecks(name, options.columns, t),
    ...ownerPolicies(options.grants, true),
  ]);
  building.table = created;
  return created;
}

/**
 * An append-only user-data table: identity and owner columns, no update columns, since no row changes after insert;
 * the helper objects refuse UPDATE and DELETE for every role (helper-sql.ts).
 */
function createOwnedAppendOnly<TName extends string, TColumns extends Builders>(
  domain: Domain,
  name: TName,
  options: UserDataOptions<TColumns>,
): DomainTable<TName, TColumns & IdentityColumns & OwnerColumns> {
  const columns = { ...options.columns, ...identityColumns(domain), ...ownerColumns(options.owner) };
  const building: Building = {};
  const created = domain.schema.table(name, columns, (t) => [
    index(`${name}_created_at_idx`).on(t.createdAt),
    index(`${name}_owner_user_id_idx`).on(t.ownerUserId),
    ...extraIndexes(name, options.indexes, t),
    ...extraUniques(name, options.unique, t),
    ...searchIndexes(name, building, t),
    ...ruleChecks(name, options.columns, t),
    ...ownerPolicies(options.grants, false),
  ]);
  building.table = created;
  return created;
}

/**
 * A domain table with the identity and update columns, soft delete when asked, a row owner and row-level security
 * for user data, and the grants and metadata every table carries (contracts/schema-dsl.md). Returns the Drizzle
 * table, so queries and drizzle-kit use it as any other.
 */
export function table<TName extends string, TColumns extends Builders>(
  domain: Domain,
  name: TName,
  options: UserDataOptions<TColumns> & { readonly appendOnly: true; readonly softDelete?: false },
): ReturnType<typeof createOwnedAppendOnly<TName, TColumns>>;
export function table<TName extends string, TColumns extends Builders>(
  domain: Domain,
  name: TName,
  options: UserDataOptions<TColumns> & { readonly softDelete: true; readonly appendOnly?: false },
): ReturnType<typeof createOwnedSoftDelete<TName, TColumns>>;
export function table<TName extends string, TColumns extends Builders>(
  domain: Domain,
  name: TName,
  options: UserDataOptions<TColumns> & { readonly softDelete?: false; readonly appendOnly?: false },
): ReturnType<typeof createOwned<TName, TColumns>>;
export function table<TName extends string, TColumns extends Builders>(
  domain: Domain,
  name: TName,
  options: SharedOptions<TColumns> & { readonly softDelete: true },
): ReturnType<typeof createSoftDelete<TName, TColumns>>;
export function table<TName extends string, TColumns extends Builders>(
  domain: Domain,
  name: TName,
  options: SharedOptions<TColumns> & { readonly softDelete?: false },
): ReturnType<typeof createPlain<TName, TColumns>>;
export function table<TName extends string, TColumns extends Builders>(domain: Domain, name: TName, options: TableOptions<TColumns>) {
  checkOptions(domain, name, options);
  if (options.kind === 'user-data') {
    if (options.appendOnly === true) {
      checkAppendOnly(domain, name, options);
      return register(createOwnedAppendOnly(domain, name, options), domain, name, 'user-data', options, { appendOnly: true });
    }
    const created =
      options.softDelete === true ? createOwnedSoftDelete(domain, name, options) : createOwned(domain, name, options);
    return register(created, domain, name, 'user-data', options);
  }
  const created =
    options.softDelete === true ? createSoftDelete(domain, name, options) : createPlain(domain, name, options);
  return register(created, domain, name, 'system', options, { valueColumn: options.value, users: options.users === true });
}

/** The parts of a lookup `lookup()` checked; defined here, so the table's record stays private to the helpers. */
export function defineLookup<TName extends string, TColumns extends Builders>(
  domain: Domain,
  name: TName,
  options: { readonly columns: TColumns; readonly value: string; readonly values: readonly LookupRow[]; readonly grants: Grants },
): ReturnType<typeof createSoftDelete<TName, TColumns>> {
  const base = { softDelete: true, grants: options.grants, columns: options.columns };
  checkOptions(domain, name, base);
  const created = createSoftDelete(domain, name, base, options.value);
  return register(created, domain, name, 'lookup', base, {
    valueColumn: () => columnByKey(created, options.value),
    lookupRows: options.values,
  });
}
