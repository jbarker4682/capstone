import type { PgColumn, PgTable } from 'drizzle-orm/pg-core';
import type { ActionRule } from 'runtime-agnostic-shared-data-contracts';
import type { ColumnOptions } from './column.ts';
import type { Domain } from './domain.ts';
import type { Grants } from './grants.ts';

// The helpers' records of the tables table() built, in a module of their own so that what reads them (column roles,
// the matcher) can be used while table() builds a table's indexes without an import cycle (issue #140)

/** `user-data` rows have a row owner and row-level security; `lookup` and `system` rows do not. */
export type TableKind = 'user-data' | 'lookup' | 'system';

/**
 * One declared row of a lookup: its key and the value references show. The key type lets `lookup()` carry a lookup's
 * declared keys as a type; every other use keeps `string`.
 */
export interface LookupRow<TKey extends string = string> {
  readonly key: TKey;
  readonly value: string;
}

/** What the helpers know about a table beyond Drizzle's definition, for `helperObjects` and `datasetMetadata`. */
export interface TableRecord {
  readonly domain: Domain;
  readonly name: string;
  readonly kind: TableKind;
  readonly softDelete: boolean;
  /** Rows are only inserted: no update columns, no change table, and UPDATE and DELETE refused for every role. */
  readonly appendOnly: boolean;
  readonly grants: Grants;
  /** The single primary-key column's key, which change rows reference. */
  readonly primaryKey: string;
  /** The domain's own columns by key, without the ones the helpers add. */
  readonly columns: Readonly<Record<string, ColumnOptions>>;
  /** Each column's label message key by column key, set as the table is defined; the metadata copies it (#328). */
  readonly messageKeys: Readonly<Record<string, string>>;
  /** The column a reference to this table shows; none for a table no reference shows. */
  readonly valueColumn: (() => PgColumn) | undefined;
  /** A lookup's declared rows, in declared order. */
  readonly lookupRows: readonly LookupRow[] | undefined;
}

const records = new WeakMap<PgTable, TableRecord>();

export function setRecord(table: PgTable, record: TableRecord): void {
  records.set(table, record);
}

export function tableRecord(table: PgTable): TableRecord {
  const record = records.get(table);
  if (record === undefined) {throw new TypeError('the table was not defined with the schema helpers table()');}
  return record;
}

/** The record of a table defined with the helpers; undefined for any other table. */
export function findRecord(table: PgTable): TableRecord | undefined {
  return records.get(table);
}

/**
 * A named write a table declares (ADR 0070): `create` writes a user's record through its dataset plan; `system-create`
 * writes a row only server code writes, such as an append-only event. Typed here only, never in the published
 * contracts.
 */
export interface ActionDeclaration {
  readonly name: string;
  readonly kind: 'create' | 'system-create';
  /**
   * Checks a column CHECK cannot make (ADR 0069), on a `create` action's writable `date` columns only; each becomes
   * the table's `<table>_validate` trigger as well as the check every write path runs before SQL.
   */
  readonly rules?: readonly ActionRule[];
}

/** What the unit of work needs to run an action: its table, the one group that may insert into it, and its rules. */
export interface ActionEntry extends ActionDeclaration {
  readonly table: PgTable;
  readonly group: string;
  readonly rules: readonly ActionRule[];
}

// Action names are global across every domain, so a caller names an action without naming its domain
const actions = new Map<string, ActionEntry>();

export function registerAction(entry: ActionEntry): void {
  if (actions.has(entry.name)) {throw new TypeError(`action ${entry.name} is declared twice`);}
  actions.set(entry.name, entry);
}

/** The action declared with this name; undefined when no loaded schema module declares it. */
export function actionEntry(name: string): ActionEntry | undefined {
  return actions.get(name);
}

/** The actions a table declared, in declared order. */
export function actionsOf(table: PgTable): ActionEntry[] {
  return [...actions.values()].filter((entry) => entry.table === table);
}
