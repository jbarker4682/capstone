import { generateDrizzleJson, generateMigration } from 'drizzle-kit/api';
import { diffHelpers, helperStatements } from './helper-changes.ts';
import { qualifiedName, readSchemaExports, type LoadedSchema } from './load-schema.ts';

/** The block `schema sync` writes to a migration for the helper objects that changed, in one fixed order. */
export function helperBlock(statements: readonly string[]): string {
  return `\n\n-- Helper objects, added by tools-schema (schema sync)\n${statements.join('\n')}\n`;
}

/** Every helper object of a schema module, owned by its table or, for the domain's own, by none. */
export function currentObjects(schema: LoadedSchema) {
  return [
    ...schema.tables.flatMap((table) => schema.helperObjects(table).map((object) => ({ ...object, owner: qualifiedName(table) }))),
    ...schema.domainHelperObjects(schema.tables).map((object) => ({ ...object, owner: undefined })),
  ];
}

/**
 * The block `schema sync` appends for each lookup it creates, and for each existing lookup whose rows changed (issue
 * #120). It follows every helper block, so the triggers that fill the rows' identity and record their changes already
 * exist.
 */
export function lookupBlock(table: string, sql: string): string {
  return `\n\n-- Lookup rows for ${table}, added by tools-schema (schema sync)\n${sql.trim()}\n`;
}

/**
 * The SQL a domain's first migration would hold for `schemaModule` (its schema entry's exports): drizzle-kit's
 * statements from an empty schema, then every helper object, then every lookup's rows, as `schema sync` writes them.
 * For functional tests that apply a fixture schema without a migrations folder.
 */
export async function migrationSql(schemaModule: unknown): Promise<string> {
  if (typeof schemaModule !== 'object' || schemaModule === null) {throw new TypeError('the schema module has no exports');}
  const schema = readSchemaExports(schemaModule);
  // A module namespace object is not a plain object; drizzle-kit reads only its values
  const exports: Record<string, unknown> = Object.fromEntries(Object.entries(schemaModule));
  const kit = await generateMigration(generateDrizzleJson({}), generateDrizzleJson(exports));
  const objects = currentObjects(schema);
  const none = { tables: new Set<string>(), columns: new Map<string, Set<string>>() };
  const statements = helperStatements(diffHelpers([], objects), objects, none, new Set());
  const helpers = statements.length === 0 ? '' : helperBlock(statements);
  const lookups = schema.tables.map((table) => {
    const sql = schema.lookupSql(table);
    return sql.trim() === '' ? '' : lookupBlock(qualifiedName(table), sql);
  });
  return `${kit.join('\n')}${helpers}${lookups.join('')}`;
}
