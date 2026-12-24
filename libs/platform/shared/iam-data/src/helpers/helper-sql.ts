import { getTableColumns } from 'drizzle-orm';
import type { PgColumn, PgTable } from 'drizzle-orm/pg-core';
import type { ActionRule } from 'runtime-agnostic-shared-data-contracts';
import type { Domain } from './domain.ts';
import type { Privilege, TableRead } from './grants.ts';
import { forceRls, quote, refusal, tableSelect, targetOf, triggerObject, type HelperKey, type HelperObject, type Target } from './helper-objects.ts';
import { changeTableObjects, isChangeTable, recordChangeObjects, rowOf, updateColumns } from './history.ts';
import { matchColumns } from './matcher.ts';
import { actionsOf } from './records.ts';
import { literal } from './rules.ts';
import { tableRecord, type TableRecord } from './table.ts';

function builtColumn(table: PgTable, record: TableRecord, key: string): PgColumn {
  const column = getTableColumns(table)[key];
  if (column === undefined) {throw new TypeError(`${record.domain.name}.${record.name}: no column ${key}`);}
  return column;
}

const ACTOR_SUFFIXES = ['at', 'by_user_id', 'by_app_id', 'by_app_version', 'by_db_role'];

/** `NEW.<prefix>_* := NULL;` for the five actor columns of an event the row has not had yet. */
function clearActor(prefix: 'updated' | 'deleted'): string {
  return ACTOR_SUFFIXES.map((suffix) => `\n  NEW.${prefix}_${suffix} := NULL;`).join('');
}

/**
 * Overwrites the identity columns on every insert, for every role, the owning migrator included, so no one can
 * supply them (critique R4-C6), and clears the update and soft-delete columns, which an append-only table does not
 * have. Not SECURITY DEFINER: `current_user` is the inserting role.
 */
function identityFunction(fn: string, softDelete: boolean, updated: boolean): string {
  return `CREATE OR REPLACE FUNCTION ${fn}() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  NEW.created_at := now();
  NEW.created_by_user_id := current_setting('ctx.user_id')::uuid;
  NEW.created_by_app_id := current_setting('ctx.app_id');
  NEW.created_by_app_version := current_setting('ctx.app_version');
  NEW.created_by_db_role := current_user;${updated ? clearActor('updated') : ''}${softDelete ? clearActor('deleted') : ''}
  RETURN NEW;
END
$$;`;
}

/**
 * An update that changes a dimension or measure fills the five `updated_*` columns from the request context and
 * the acting role (`current_user`, as the identity trigger records); any other update keeps them as they were, so no
 * one can set them. A soft
 * delete alone is not an update: the `deleted_*` columns record it. A soft-deleted row cannot be updated. Not
 * SECURITY DEFINER: it sets columns the caller has no UPDATE grant on, which a BEFORE trigger may.
 */
function updateFunction(fn: string, dataNames: readonly string[], softDelete: boolean): string {
  const keep = (indent: string) => ACTOR_SUFFIXES.map((suffix) => `\n${indent}NEW.updated_${suffix} := OLD.updated_${suffix};`).join('');
  const refuseDeleted = softDelete
    ? `
    IF OLD.deleted_at IS NOT NULL THEN
      RAISE EXCEPTION 'changing a soft-deleted row of %.% is refused', TG_TABLE_SCHEMA, TG_TABLE_NAME
        USING ERRCODE = 'insufficient_privilege';
    END IF;`
    : '';
  const body =
    dataNames.length === 0
      ? keep('  ')
      : `
  IF ${rowOf('NEW', dataNames)} IS DISTINCT FROM ${rowOf('OLD', dataNames)} THEN${refuseDeleted}
    NEW.updated_at := clock_timestamp();
    NEW.updated_by_user_id := current_setting('ctx.user_id')::uuid;
    NEW.updated_by_app_id := current_setting('ctx.app_id');
    NEW.updated_by_app_version := current_setting('ctx.app_version');
    NEW.updated_by_db_role := current_user;
  ELSE${keep('    ')}
  END IF;`;
  return `CREATE OR REPLACE FUNCTION ${fn}() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN${body}
  RETURN NEW;
END
$$;`;
}

/**
 * A soft delete sets only `deleted_at`; this fills the time and the other four columns from the request context
 * and the acting role (`current_user`), and refuses a repeat soft delete, an undelete, or any other change to
 * the deleted columns (critique R5-C5). Not SECURITY DEFINER: it sets columns the caller has no UPDATE grant on,
 * which a BEFORE trigger may (research R16 re-check).
 */
function softDeleteFunction(fn: string): string {
  const image = (row: string) =>
    `(${row}.deleted_at, ${row}.deleted_by_user_id, ${row}.deleted_by_app_id, ${row}.deleted_by_app_version, ${row}.deleted_by_db_role)`;
  return `CREATE OR REPLACE FUNCTION ${fn}() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF OLD.deleted_at IS NOT NULL THEN
    IF ${image('NEW')} IS DISTINCT FROM ${image('OLD')} THEN
      RAISE EXCEPTION 'changing a soft-deleted row of %.% is refused', TG_TABLE_SCHEMA, TG_TABLE_NAME
        USING ERRCODE = 'insufficient_privilege';
    END IF;
  ELSIF NEW.deleted_at IS NOT NULL THEN
    NEW.deleted_at := clock_timestamp();
    NEW.deleted_by_user_id := current_setting('ctx.user_id')::uuid;
    NEW.deleted_by_app_id := current_setting('ctx.app_id');
    NEW.deleted_by_app_version := current_setting('ctx.app_version');
    NEW.deleted_by_db_role := current_user;
  ELSIF ${image('NEW')} IS DISTINCT FROM ${image('OLD')} THEN
    RAISE EXCEPTION 'setting deleted columns of %.% without deleted_at is refused', TG_TABLE_SCHEMA, TG_TABLE_NAME
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END
$$;`;
}

/** One action rule as the trigger checks it: its kind, the column, and the constraint name its refusal carries. */
interface RuleCheck {
  readonly kind: ActionRule['kind'];
  readonly column: string;
  readonly constraint: string;
}

/**
 * Each rule kind as the trigger compiles it: the suffix of its constraint name and its clause. One entry per kind the
 * contract declares, so a new kind fails to compile here until its SQL is written, rather than being checked as
 * another kind.
 */
const RULE_SQL: {
  readonly [Kind in ActionRule['kind']]: { readonly suffix: string; readonly clause: (check: RuleCheck, today: string) => string };
} = {
  maxDate: {
    suffix: 'max_date',
    clause: ({ column, constraint }, today) => {
      const name = quote(column);
      return `
  IF (TG_OP = 'INSERT' OR NEW.${name} IS DISTINCT FROM OLD.${name}) AND NEW.${name} > ${today} THEN
    RAISE EXCEPTION 'after-today' USING ERRCODE = 'check_violation', CONSTRAINT = ${literal(constraint)};
  END IF;`;
    },
  },
};

/** The rules of the table's actions, one check per kind and column, named `<table>_<column>_<kind suffix>`. */
function ruleChecks(table: PgTable, record: TableRecord): RuleCheck[] {
  const checks = new Map<string, RuleCheck>();
  for (const rule of actionsOf(table).flatMap((entry) => entry.rules)) {
    const column = builtColumn(table, record, rule.field).name;
    const constraint = `${record.name}_${column}_${RULE_SQL[rule.kind].suffix}`;
    checks.set(constraint, { kind: rule.kind, column, constraint });
  }
  return [...checks.values()];
}

/**
 * Refuses a value an action rule forbids, in the request's time zone (`ctx.time_zone`, UTC when unset), one check
 * per rule (ADR 0069, #228): a CHECK cannot, since a date's answer must not change from day to day. An update that
 * leaves the value as it was passes, so a row dated today stays editable tomorrow. Not SECURITY DEFINER; it reads
 * only the row.
 */
function validateFunction(fn: string, checks: readonly RuleCheck[]): string {
  const today = `(now() AT TIME ZONE coalesce(nullif(current_setting('ctx.time_zone', true), ''), 'UTC'))::date`;
  const clauses = checks.map((check) => RULE_SQL[check.kind].clause(check, today)).join('');
  return `CREATE OR REPLACE FUNCTION ${fn}() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN${clauses}
  RETURN NEW;
END
$$;`;
}

/**
 * INSERT goes only on the domain's own columns that a caller may supply: never the identity or deleted columns
 * (added by the helpers, so not among the domain's columns), nor identity or generated columns (critique R6-C3).
 */
function insertColumns(table: PgTable, record: TableRecord): string[] {
  return Object.keys(record.columns)
    .map((key) => builtColumn(table, record, key))
    .filter((column) => column.generatedIdentity === undefined && column.generated === undefined)
    .map((column) => column.name);
}

/** UPDATE goes only on the dimension and measure columns, never keys, identity, or internal columns (contracts/roles.md). */
function updateNames(table: PgTable, record: TableRecord): string[] {
  const { dataNames } = updateColumns(table);
  if (dataNames.length === 0) {throw new TypeError(`${record.domain.name}.${record.name}: update is granted, but no column is a dimension or measure`);}
  return dataNames;
}

function columnGrant(target: Target, role: string, privilege: 'select' | 'insert' | 'update', column: string): HelperObject {
  const key: HelperKey = { kind: 'column-grant', schema: target.schema, table: target.table, role, privilege, column };
  return { key, sql: `GRANT ${privilege.toUpperCase()} (${quote(column)}) ON ${target.qualified} TO ${quote(role)};` };
}

/** One object per role, privilege, and column, so a single column's grant can change on its own (issue #140). */
function grantObjects(table: PgTable, record: TableRecord, target: Target, role: string, privileges: readonly Privilege[]): HelperObject[] {
  return privileges.flatMap((privilege) => {
    if (typeof privilege === 'object') {
      return privilege.select.map((key) => columnGrant(target, role, 'select', builtColumn(table, record, key).name));
    }
    switch (privilege) {
      case 'select':
        return [tableSelect(target, role)];
      case 'insert':
        return insertColumns(table, record).map((name) => columnGrant(target, role, 'insert', name));
      case 'update':
        return updateNames(table, record).map((name) => columnGrant(target, role, 'update', name));
      case 'soft-delete':
        return [columnGrant(target, role, 'update', 'deleted_at')];
    }
  });
}

function functionObject(schema: string, name: string, sql: string): HelperObject {
  return { key: { kind: 'function', schema, name }, sql };
}

/**
 * The objects the schema builder cannot express, for one table (contracts/schema-dsl.md): its trigger functions and
 * triggers, the ones that write its change rows included, FORCE row-level security for user data, refusal of DELETE
 * and TRUNCATE for every role, the table owner included (critique R7-C2), and its grants, one per role, privilege, and
 * column; a change table gets its own (`changeTableObjects`), and an append-only table refuses UPDATE as well. Schema usage is per domain (`domainHelperObjects`).
 */
export function helperObjects(table: PgTable): HelperObject[] {
  if (isChangeTable(table)) {return changeTableObjects(table);}
  const record = tableRecord(table);
  const schema = record.domain.name;
  const target = targetOf(schema, record.name);
  // Trigger functions live in the domain's schema, named after their table
  const fn = (suffix: string) => ({ name: `${record.name}_${suffix}`, qualified: `${quote(schema)}.${quote(`${record.name}_${suffix}`)}` });
  const trigger = (name: string, when: string, called: { qualified: string }) =>
    triggerObject(target, name, `CREATE OR REPLACE TRIGGER ${name} ${when} ON ${target.qualified} FOR EACH ROW EXECUTE FUNCTION ${called.qualified}();`);
  const identity = fn('set_identity');
  const objects: HelperObject[] = [
    functionObject(schema, identity.name, identityFunction(identity.qualified, record.softDelete, !record.appendOnly)),
    trigger('set_identity', 'BEFORE INSERT', identity),
  ];
  const checks = ruleChecks(table, record);
  if (checks.length > 0) {
    const validate = fn('validate');
    objects.push(functionObject(schema, validate.name, validateFunction(validate.qualified, checks)), trigger('validate', 'BEFORE INSERT OR UPDATE', validate));
  }
  if (record.appendOnly) {
    // Each row is its own audit record: no update trigger and no change rows; UPDATE and DELETE are refused for every
    // role, the owning migrator included, as on change tables
    objects.push(
      forceRls(target),
      refusal(target, 'refuse_change', 'BEFORE UPDATE OR DELETE', 'ROW'),
      refusal(target, 'refuse_truncate', 'BEFORE TRUNCATE', 'STATEMENT'),
    );
    for (const [role, privileges] of Object.entries(record.grants)) {objects.push(...grantObjects(table, record, target, role, privileges));}
    return objects;
  }
  const updated = fn('set_updated');
  objects.push(
    functionObject(schema, updated.name, updateFunction(updated.qualified, updateColumns(table).dataNames, record.softDelete)),
    trigger('set_updated', 'BEFORE UPDATE', updated),
  );
  if (record.softDelete) {
    const softDelete = fn('soft_delete');
    objects.push(functionObject(schema, softDelete.name, softDeleteFunction(softDelete.qualified)), trigger('soft_delete', 'BEFORE UPDATE', softDelete));
  }
  if (record.kind === 'user-data') {objects.push(forceRls(target));}
  objects.push(refusal(target, 'refuse_delete', 'BEFORE DELETE', 'ROW'), refusal(target, 'refuse_truncate', 'BEFORE TRUNCATE', 'STATEMENT'));
  for (const [role, privileges] of Object.entries(record.grants)) {objects.push(...grantObjects(table, record, target, role, privileges));}
  objects.push(...recordChangeObjects(table));
  return objects;
}

/** Every role a domain's grants name on a schema, as `GRANT USAGE`; the roles that use the matcher also get sys. */
function usage(schema: string, role: string): HelperObject {
  return { key: { kind: 'schema-usage', schema, role }, sql: `GRANT USAGE ON SCHEMA ${quote(schema)} TO ${quote(role)};` };
}

function keyed(objects: Map<string, HelperObject>): (object: HelperObject) => void {
  return (object) => objects.set(JSON.stringify(object.key), object);
}

/**
 * One group's grants on tables it reads from another domain: one per column, as a table's own `{ select: [...] }`
 * grants, plus USAGE on each read table's schema, and on sys when the matcher indexes that table, the rule
 * `domainHelperObjects` applies to a domain's own tables (ADR 0073).
 */
export function readHelperObjects(group: string, reads: readonly TableRead[]): HelperObject[] {
  const objects = new Map<string, HelperObject>();
  const add = keyed(objects);
  for (const { table, select } of reads) {
    const record = tableRecord(table);
    for (const object of grantObjects(table, record, targetOf(record.domain.name, record.name), group, [{ select }])) {add(object);}
    add(usage(record.domain.name, group));
    if (matchColumns(table).length > 0) {add(usage('sys', group));}
  }
  return [...objects.values()];
}

// The domain the tables belong to; reads are declared once per domain, so tables of two domains would mix them
function ownerOf(tables: readonly PgTable[]): Domain | undefined {
  const owners = new Map<string, Domain>();
  for (const table of tables) {
    if (isChangeTable(table)) {continue;}
    const owner = tableRecord(table).domain;
    owners.set(owner.name, owner);
  }
  if (owners.size > 1) {throw new TypeError(`domain helper objects take one domain's tables, not ${[...owners.keys()].sort().join(' and ')}`);}
  return [...owners.values()][0];
}

/**
 * The objects of a whole domain, from all the tables its schema entry exports: USAGE on the domain's schema for
 * every role any of its tables grants something, USAGE on sys for the roles that read a table the matcher indexes,
 * since its operator and index class live there (ADR 0049), and the domain's `reads` of the domains it depends on
 * (ADR 0073). Per domain, so dropping one table keeps what others need.
 */
export function domainHelperObjects(tables: readonly PgTable[]): HelperObject[] {
  const objects = new Map<string, HelperObject>();
  const add = keyed(objects);
  for (const table of tables) {
    const matched = !isChangeTable(table) && matchColumns(table).length > 0;
    for (const { key } of helperObjects(table)) {
      if (key.kind !== 'table-grant' && key.kind !== 'column-grant') {continue;}
      add(usage(key.schema, key.role));
      if (matched && key.privilege === 'select') {add(usage('sys', key.role));}
    }
  }
  const owner = ownerOf(tables);
  if (owner !== undefined) {
    for (const [group, reads] of Object.entries(owner.reads)) {
      for (const { table } of reads) {
        const read = tableRecord(table);
        if (!owner.dependsOn.includes(read.domain.name)) {
          throw new TypeError(`${owner.name}: ${group} reads ${read.domain.name}.${read.name}, a domain ${owner.name} does not depend on`);
        }
      }
      for (const object of readHelperObjects(group, reads)) {add(object);}
    }
  }
  return [...objects.values()].sort((a, b) => JSON.stringify(a.key).localeCompare(JSON.stringify(b.key)));
}
