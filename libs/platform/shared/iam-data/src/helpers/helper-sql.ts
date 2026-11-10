import { getTableColumns } from 'drizzle-orm';
import type { PgColumn, PgTable } from 'drizzle-orm/pg-core';
import type { Privilege } from './grants.ts';
import { forceRls, quote, refusal, tableSelect, targetOf, triggerObject, type HelperKey, type HelperObject, type Target } from './helper-objects.ts';
import { changeTableObjects, isChangeTable, recordChangeObjects, rowOf, updateColumns } from './history.ts';
import { matchColumns } from './matcher.ts';
import { tableRecord, type TableRecord } from './table.ts';

function builtColumn(table: PgTable, record: TableRecord, key: string): PgColumn {
  const column = getTableColumns(table)[key];
  if (column === undefined) throw new TypeError(`${record.domain.name}.${record.name}: no column ${key}`);
  return column;
}

const ACTOR_SUFFIXES = ['at', 'by_user_id', 'by_app_id', 'by_app_version', 'by_db_role'];

/** `NEW.<prefix>_* := NULL;` for the five actor columns of an event the row has not had yet. */
function clearActor(prefix: 'updated' | 'deleted'): string {
  return ACTOR_SUFFIXES.map((suffix) => `\n  NEW.${prefix}_${suffix} := NULL;`).join('');
}

/**
 * Overwrites the identity columns on every insert, for every role, the owning migrator included, so no one can
 * supply them (critique R4-C6), and clears the update and soft-delete columns. Not SECURITY DEFINER: `current_user`
 * is the inserting role.
 */
function identityFunction(fn: string, softDelete: boolean): string {
  return `CREATE OR REPLACE FUNCTION ${fn}() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  NEW.created_at := now();
  NEW.created_by_user_id := current_setting('ctx.user_id')::uuid;
  NEW.created_by_app_id := current_setting('ctx.app_id');
  NEW.created_by_app_version := current_setting('ctx.app_version');
  NEW.created_by_db_role := current_user;${clearActor('updated')}${softDelete ? clearActor('deleted') : ''}
  RETURN NEW;
END
$$;`;
}

/**
 * An update that changes a dimension or measure fills the five `updated_*` columns from the request context and
 * the executing login (`session_user`); any other update keeps them as they were, so no one can set them. A soft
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
    NEW.updated_by_db_role := session_user;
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
 * and the executing login (`session_user`), and refuses a repeat soft delete, an undelete, or any other change to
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
    NEW.deleted_by_db_role := session_user;
  ELSIF ${image('NEW')} IS DISTINCT FROM ${image('OLD')} THEN
    RAISE EXCEPTION 'setting deleted columns of %.% without deleted_at is refused', TG_TABLE_SCHEMA, TG_TABLE_NAME
      USING ERRCODE = 'insufficient_privilege';
  END IF;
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
  if (dataNames.length === 0) throw new TypeError(`${record.domain.name}.${record.name}: update is granted, but no column is a dimension or measure`);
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
 * column; a change table gets its own (`changeTableObjects`). Schema usage is per domain (`domainHelperObjects`).
 */
export function helperObjects(table: PgTable): HelperObject[] {
  if (isChangeTable(table)) return changeTableObjects(table);
  const record = tableRecord(table);
  const schema = record.domain.name;
  const target = targetOf(schema, record.name);
  // Trigger functions live in the domain's schema, named after their table
  const fn = (suffix: string) => ({ name: `${record.name}_${suffix}`, qualified: `${quote(schema)}.${quote(`${record.name}_${suffix}`)}` });
  const trigger = (name: string, when: string, called: { qualified: string }) =>
    triggerObject(target, name, `CREATE OR REPLACE TRIGGER ${name} ${when} ON ${target.qualified} FOR EACH ROW EXECUTE FUNCTION ${called.qualified}();`);
  const identity = fn('set_identity');
  const updated = fn('set_updated');
  const objects: HelperObject[] = [
    functionObject(schema, identity.name, identityFunction(identity.qualified, record.softDelete)),
    trigger('set_identity', 'BEFORE INSERT', identity),
    functionObject(schema, updated.name, updateFunction(updated.qualified, updateColumns(table).dataNames, record.softDelete)),
    trigger('set_updated', 'BEFORE UPDATE', updated),
  ];
  if (record.softDelete) {
    const softDelete = fn('soft_delete');
    objects.push(functionObject(schema, softDelete.name, softDeleteFunction(softDelete.qualified)), trigger('soft_delete', 'BEFORE UPDATE', softDelete));
  }
  if (record.kind === 'user-data') objects.push(forceRls(target));
  objects.push(refusal(target, 'refuse_delete', 'BEFORE DELETE', 'ROW'), refusal(target, 'refuse_truncate', 'BEFORE TRUNCATE', 'STATEMENT'));
  for (const [role, privileges] of Object.entries(record.grants)) objects.push(...grantObjects(table, record, target, role, privileges));
  objects.push(...recordChangeObjects(table));
  return objects;
}

/** Every role a domain's grants name on a schema, as `GRANT USAGE`; the roles that use the matcher also get sys. */
function usage(schema: string, role: string): HelperObject {
  return { key: { kind: 'schema-usage', schema, role }, sql: `GRANT USAGE ON SCHEMA ${quote(schema)} TO ${quote(role)};` };
}

/**
 * The objects of a whole domain, from all the tables its schema entry exports: USAGE on the domain's schema for
 * every role any of its tables grants something, and USAGE on sys for the roles that read a table the matcher indexes,
 * since its operator and index class live there (ADR 0049). Per domain, so dropping one table keeps what others need.
 */
export function domainHelperObjects(tables: readonly PgTable[]): HelperObject[] {
  const objects = new Map<string, HelperObject>();
  const add = (object: HelperObject) => objects.set(JSON.stringify(object.key), object);
  for (const table of tables) {
    const matched = !isChangeTable(table) && matchColumns(table).length > 0;
    for (const { key } of helperObjects(table)) {
      if (key.kind !== 'table-grant' && key.kind !== 'column-grant') continue;
      add(usage(key.schema, key.role));
      if (matched && key.privilege === 'select') add(usage('sys', key.role));
    }
  }
  return [...objects.values()].sort((a, b) => JSON.stringify(a.key).localeCompare(JSON.stringify(b.key)));
}
