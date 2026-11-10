/**
 * One object the schema helpers create that drizzle-kit cannot, keyed by its PostgreSQL identity (issue #140).
 * tools-schema fingerprints each object's SQL and writes only the objects that were added, changed, or removed, and a
 * removed object's DROP or REVOKE from its recorded key, so each kind's key holds everything that statement names.
 */
export type HelperKey =
  | { readonly kind: 'function'; readonly schema: string; readonly name: string }
  | { readonly kind: 'trigger'; readonly schema: string; readonly table: string; readonly name: string }
  | { readonly kind: 'force-rls'; readonly schema: string; readonly table: string }
  | { readonly kind: 'table-grant'; readonly schema: string; readonly table: string; readonly role: string; readonly privilege: 'select' }
  | {
      readonly kind: 'column-grant';
      readonly schema: string;
      readonly table: string;
      readonly role: string;
      readonly privilege: 'select' | 'insert' | 'update';
      readonly column: string;
    }
  | { readonly kind: 'schema-usage'; readonly schema: string; readonly role: string };

/**
 * A helper object and the SQL that creates it. The SQL creates it or replaces an older version (CREATE OR REPLACE,
 * GRANT), so the same statement serves a new object and a changed one.
 */
export interface HelperObject {
  readonly key: HelperKey;
  readonly sql: string;
}

// Every name here passed the helpers' name patterns ([a-z][a-z0-9_]*), so quoting never needs escaping
export function quote(name: string): string {
  return `"${name}"`;
}

/** Where a table's helper objects go: its schema and name, raw for keys and quoted for SQL. */
export interface Target {
  readonly schema: string;
  readonly table: string;
  readonly qualified: string;
}

export function triggerObject(target: Target, name: string, sql: string): HelperObject {
  return { key: { kind: 'trigger', schema: target.schema, table: target.table, name }, sql };
}

/** A table-wide SELECT, as a grant object; also what a change table's readers get. */
export function tableSelect(target: Target, role: string): HelperObject {
  const key: HelperKey = { kind: 'table-grant', schema: target.schema, table: target.table, role, privilege: 'select' };
  return { key, sql: `GRANT SELECT ON ${target.qualified} TO ${quote(role)};` };
}

/** The target of a table in a domain's schema. */
export function targetOf(schema: string, table: string): Target {
  return { schema, table, qualified: `${quote(schema)}.${quote(table)}` };
}

/** FORCE makes row-level security apply to the table owner too; drizzle-kit writes ENABLE with the policies. */
export function forceRls(target: Target): HelperObject {
  return { key: { kind: 'force-rls', schema: target.schema, table: target.table }, sql: `ALTER TABLE ${target.qualified} FORCE ROW LEVEL SECURITY;` };
}

/** A trigger that runs sys.refuse_change(), the shared refusal migrate() creates. */
export function refusal(target: Target, name: string, when: string, forEach: 'ROW' | 'STATEMENT'): HelperObject {
  return triggerObject(target, name, `CREATE OR REPLACE TRIGGER ${name} ${when} ON ${target.qualified} FOR EACH ${forEach} EXECUTE FUNCTION sys.refuse_change();`);
}

