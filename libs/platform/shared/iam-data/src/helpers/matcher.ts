import { sql, type SQL, type SQLWrapper } from 'drizzle-orm';
import { index, type ExtraConfigColumn, type IndexBuilder, type PgColumn, type PgTable } from 'drizzle-orm/pg-core';
import { columnRoles } from './roles.ts';

/**
 * Fuzzy matching for the `like` operator (ADR 0049): the extension it needs, an index per text dimension, and the
 * condition the query engine puts straight into a query, so PostgreSQL can use the index.
 */
export interface Matcher {
  readonly name: string;
  /** The extension the matcher needs, installed into sys by migrate() on every run (issue #140). */
  readonly extension: string;
  /** The index on one column, which table() adds to the table's own indexes, so drizzle-kit writes and drops it. */
  index(table: string, column: ExtraConfigColumn): IndexBuilder;
  condition(column: SQLWrapper, term: string): SQL;
}

export const pgTrgmMatcher: Matcher = {
  name: 'pg_trgm',
  extension: 'pg_trgm',
  // Index names cannot be schema-qualified and must be unique in the schema, hence the table in the name
  index: (table, column) => index(`${table}_${column.name}_trgm`).using('gin', column.op('sys.gin_trgm_ops')),
  // The term is a bound parameter and % is similarity, not LIKE, so % and _ in a term are plain characters
  condition: (column, term) => sql`${column} OPERATOR(sys.%) ${term}`,
};

/** The one selection line: swapping the matcher means a new Matcher here; schema sync rewrites the indexes. */
export const matcher: Matcher = pgTrgmMatcher;

/** The extensions every tenant's migrations need; the migration job and test tenants pass them to migrate(). */
export const REQUIRED_EXTENSIONS: readonly string[] = [matcher.extension];

/**
 * The columns `like` filters directly: text dimensions of the table itself. A reference is matched through its
 * referenced table's value column, which that table indexes; a uuid has no text to match.
 */
export function matchColumns(table: PgTable): PgColumn[] {
  return columnRoles(table)
    .filter((info) => info.role === 'dimension' && info.value === undefined)
    .map((info) => info.column)
    .filter((column) => {
      const type = column.getSQLType();
      return type === 'text' || type.startsWith('varchar');
    });
}
