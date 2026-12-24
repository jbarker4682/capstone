import { parse, SqlError } from 'libpg-query';

/** What the generators own in a domain: its schemas and its tables, by qualified name. */
export type Generated = {
  readonly schemas: ReadonlySet<string>;
  readonly tables: ReadonlySet<string>;
};

function isObject(value: unknown): value is { [key: string]: unknown } {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function items(value: unknown): readonly unknown[] {
  return Array.isArray(value) ? value : [];
}

/** The `sval` of each `{ String: { sval } }` node in a list, e.g. a qualified name's parts. */
function names(value: unknown): string[] {
  return items(value).flatMap((item) => {
    const node = isObject(item) ? item['String'] : undefined;
    return isObject(node) && typeof node['sval'] === 'string' ? [node['sval']] : [];
  });
}

/** `schema.table` of a `RangeVar`; no schema reads as the empty string, which no generated table has. */
function relation(value: unknown): string {
  const node = isObject(value) && isObject(value['RangeVar']) ? value['RangeVar'] : value;
  if (!isObject(node)) {return '';}
  const schema = typeof node['schemaname'] === 'string' ? node['schemaname'] : '';
  return `${schema}.${typeof node['relname'] === 'string' ? node['relname'] : ''}`;
}

// Statements that create or change tables, columns, indexes, policies, or schemas: what drizzle-kit writes from
// src/schema/, so a hand-written one would leave the schema and the database apart
const SCHEMA_STATEMENTS: Readonly<Record<string, string>> = {
  CreateStmt: 'creates a table',
  AlterTableStmt: 'alters a table',
  RenameStmt: 'renames an object',
  IndexStmt: 'creates an index',
  CreatePolicyStmt: 'creates a policy',
  AlterPolicyStmt: 'alters a policy',
  CreateSchemaStmt: 'creates a schema',
};
const SCHEMA_DROPS = new Set(['OBJECT_TABLE', 'OBJECT_INDEX', 'OBJECT_SCHEMA', 'OBJECT_POLICY']);

/**
 * Why a statement that names a table is refused: a table without its schema resolves through search_path, so it
 * may be a generated table under another name (issue #140, PR #141 review); a generated table's helper objects are
 * schema sync's.
 */
function onTable(table: string, what: string, owner: string, generated: Generated): string | undefined {
  if (table.startsWith('.')) {return `${what} on ${table.slice(1)} without naming its schema, so the table cannot be checked`;}
  return generated.tables.has(table) ? `${what} on ${table}, whose ${owner} schema sync writes` : undefined;
}

/** Why one statement is refused, or undefined when add-sql may write it. */
function refusal(type: string, node: { [key: string]: unknown }, generated: Generated): string | undefined {
  const known = SCHEMA_STATEMENTS[type];
  if (known !== undefined) {return `${known}, which schema sync writes from src/schema/`;}
  // A DO block's body is not parsed here, so it could hide any of the statements above
  if (type === 'DoStmt') {return 'is a DO block, whose statements cannot be checked';}
  if (type === 'CreateTrigStmt') {return onTable(relation(node['relation']), 'creates a trigger', 'triggers', generated);}
  if (type === 'CreateFunctionStmt') {
    const [schema] = names(node['funcname']);
    const qualified = names(node['funcname']).length === 2;
    if (!qualified || (schema !== undefined && generated.schemas.has(schema))) {
      return qualified ? `creates a function in ${schema}, whose functions schema sync writes` : 'creates a function without naming its schema';
    }
  }
  if (type === 'DropStmt') {
    const removeType = node['removeType'];
    if (typeof removeType === 'string' && SCHEMA_DROPS.has(removeType)) {return 'drops a table, index, schema, or policy, which schema sync writes';}
    for (const object of items(node['objects'])) {
      const list = isObject(object) && isObject(object['List']) ? names(object['List']['items']) : [];
      const withArgs = isObject(object) && isObject(object['ObjectWithArgs']) ? names(object['ObjectWithArgs']['objname']) : [];
      // DROP TRIGGER name ON [schema.]table: the list is the table's name parts, then the trigger's
      if (removeType === 'OBJECT_TRIGGER' && list.length >= 2) {
        const table = `${list.slice(0, -2).join('.')}.${list[list.length - 2] ?? ''}`;
        const why = onTable(table, 'drops a trigger', 'triggers', generated);
        if (why !== undefined) {return why;}
      }
      if (removeType === 'OBJECT_FUNCTION' && withArgs[0] !== undefined && generated.schemas.has(withArgs[0])) {
        return `drops a function in ${withArgs[0]}, whose functions schema sync writes`;
      }
    }
  }
  if (type === 'GrantStmt') {
    // ON ALL TABLES IN SCHEMA lists schemas, not tables, so it is checked like a grant on the schema itself
    const inSchema = node['targtype'] === 'ACL_TARGET_ALL_IN_SCHEMA';
    for (const object of items(node['objects'])) {
      if (node['objtype'] === 'OBJECT_TABLE' && !inSchema) {
        const why = onTable(relation(object), 'grants or revokes', 'grants', generated);
        if (why !== undefined) {return why;}
      }
      const [schema] = names([object]);
      if ((node['objtype'] === 'OBJECT_SCHEMA' || inSchema) && schema !== undefined && generated.schemas.has(schema)) {
        return inSchema
          ? `grants or revokes on every table in schema ${schema}, whose grants schema sync writes`
          : `grants or revokes on schema ${schema}, whose usage schema sync writes`;
      }
    }
  }
  return undefined;
}

/** The line of the first character at or after `offset` that is not white space (a statement's location is just after the previous one's `;`). */
function lineOf(text: string, offset: number): number {
  let at = offset;
  while (at < text.length && text.charAt(at).trim() === '') {at += 1;}
  return text.slice(0, at).split('\n').length;
}

/**
 * Why add-sql refuses the SQL, if it does (issue #140): it does not parse as PostgreSQL 17, or a statement does what
 * the generators do (tables, columns, indexes, policies, schemas, or triggers, functions, and grants on the domain's
 * generated tables and schemas). Read from PostgreSQL's own parse tree, never from the text (libpg-query).
 */
export async function sqlProblems(text: string, generated: Generated): Promise<string[]> {
  let parsed: unknown;
  try {
    parsed = await parse(text);
  } catch (error) {
    if (!(error instanceof SqlError)) {throw error;}
    const at = error.sqlDetails === undefined ? '' : ` (line ${lineOf(text, error.sqlDetails.cursorPosition)})`;
    return [`the SQL does not parse: ${error.message}${at}`];
  }
  const statements = isObject(parsed) ? items(parsed['stmts']) : [];
  if (statements.length === 0) {return ['the file holds no statement'];}
  return statements.flatMap((raw, index) => {
    const stmt = isObject(raw) && isObject(raw['stmt']) ? raw['stmt'] : {};
    const [type] = Object.keys(stmt);
    const node = type === undefined ? undefined : stmt[type];
    if (type === undefined || !isObject(node)) {return [];}
    const location = isObject(raw) && typeof raw['stmt_location'] === 'number' ? raw['stmt_location'] : 0;
    const why = refusal(type, node, generated);
    return why === undefined ? [] : [`statement ${index + 1} (line ${lineOf(text, location)}) ${why}`];
  });
}
