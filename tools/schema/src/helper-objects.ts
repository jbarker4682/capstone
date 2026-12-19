// The helper objects a schema module's helperObjects and domainHelperObjects return (contracts/schema-dsl.md), checked
// here because a tool cannot import the schema helpers' types (they are a platform library, issue #140)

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

export type HelperObject = { readonly key: HelperKey; readonly sql: string };

const NAME = /^[a-z][a-z0-9_]*$/;
const COLUMN_PRIVILEGES = new Set(['select', 'insert', 'update']);

function isObject(value: unknown): value is { [key: string]: unknown } {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** A name the key carries; removal SQL quotes it, so only the names the helpers allow pass. */
function name(value: { [key: string]: unknown }, field: string, where: string): string {
  const found = value[field];
  if (typeof found !== 'string' || !NAME.test(found)) {throw new TypeError(`${where}: key.${field} must match ^[a-z][a-z0-9_]*$`);}
  return found;
}

/** A helper object's key, from a schema module's output or tables.json. */
export function narrowKey(value: unknown, where: string): HelperKey {
  if (!isObject(value)) {throw new TypeError(`${where}: key is not an object`);}
  const schema = name(value, 'schema', where);
  switch (value['kind']) {
    case 'function':
      return { kind: 'function', schema, name: name(value, 'name', where) };
    case 'trigger':
      return { kind: 'trigger', schema, table: name(value, 'table', where), name: name(value, 'name', where) };
    case 'force-rls':
      return { kind: 'force-rls', schema, table: name(value, 'table', where) };
    case 'table-grant':
      if (value['privilege'] !== 'select') {throw new TypeError(`${where}: a table grant's privilege must be select`);}
      return { kind: 'table-grant', schema, table: name(value, 'table', where), role: name(value, 'role', where), privilege: 'select' };
    case 'column-grant': {
      const privilege = value['privilege'];
      if (privilege !== 'select' && privilege !== 'insert' && privilege !== 'update') {
        throw new TypeError(`${where}: a column grant's privilege must be one of ${[...COLUMN_PRIVILEGES].join(', ')}`);
      }
      const table = name(value, 'table', where);
      return { kind: 'column-grant', schema, table, role: name(value, 'role', where), privilege, column: name(value, 'column', where) };
    }
    case 'schema-usage':
      return { kind: 'schema-usage', schema, role: name(value, 'role', where) };
    default:
      throw new TypeError(`${where}: unknown key kind ${String(value['kind'])}`);
  }
}

/** The objects a schema module returned, checked one by one. */
export function narrowObjects(value: unknown, where: string): HelperObject[] {
  if (!Array.isArray(value)) {throw new TypeError(`${where} did not return a list`);}
  const items: readonly unknown[] = value;
  return items.map((item, index) => {
    const at = `${where}[${index}]`;
    if (!isObject(item) || typeof item['sql'] !== 'string') {throw new TypeError(`${at} needs a key and sql`);}
    return { key: narrowKey(item['key'], at), sql: item['sql'] };
  });
}

/** One string per key, the same whatever order a key's fields were written in, to compare keys by. */
export function keyId(key: HelperKey): string {
  const parts: string[] = [key.kind, key.schema];
  if (key.kind === 'function') {parts.push(key.name);}
  if (key.kind === 'trigger') {parts.push(key.table, key.name);}
  if (key.kind === 'force-rls') {parts.push(key.table);}
  if (key.kind === 'table-grant') {parts.push(key.table, key.role, key.privilege);}
  if (key.kind === 'column-grant') {parts.push(key.table, key.role, key.privilege, key.column);}
  if (key.kind === 'schema-usage') {parts.push(key.role);}
  return parts.join(' ');
}

/** The table a key names, as `schema.table`; none for a function or schema usage. */
export function tableOf(key: HelperKey): string | undefined {
  return key.kind === 'function' || key.kind === 'schema-usage' ? undefined : `${key.schema}.${key.table}`;
}

// narrowKey let only [a-z][a-z0-9_]* names through, so quoting never needs escaping
function quote(value: string): string {
  return `"${value}"`;
}

/** The statement that removes an object, from its recorded key alone, since the schema no longer produces it. */
export function removalSql(key: HelperKey): string {
  const schema = quote(key.schema);
  switch (key.kind) {
    case 'function':
      return `DROP FUNCTION ${schema}.${quote(key.name)}();`;
    case 'trigger':
      return `DROP TRIGGER ${quote(key.name)} ON ${schema}.${quote(key.table)};`;
    case 'force-rls':
      return `ALTER TABLE ${schema}.${quote(key.table)} NO FORCE ROW LEVEL SECURITY;`;
    case 'table-grant':
      return `REVOKE ${key.privilege.toUpperCase()} ON ${schema}.${quote(key.table)} FROM ${quote(key.role)};`;
    case 'column-grant':
      return `REVOKE ${key.privilege.toUpperCase()} (${quote(key.column)}) ON ${schema}.${quote(key.table)} FROM ${quote(key.role)};`;
    case 'schema-usage':
      return `REVOKE USAGE ON SCHEMA ${schema} FROM ${quote(key.role)};`;
  }
}
