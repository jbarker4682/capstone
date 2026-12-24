import { sql, type SQL, type SQLWrapper } from 'drizzle-orm';
import { index, type ExtraConfigColumn, type IndexBuilder, type PgColumn, type PgTable } from 'drizzle-orm/pg-core';
import { sql as pgSql, type Queryable } from 'platform-shared-postgres';
import { findRecord } from './records.ts';
import { columnRoles } from './roles.ts';

/**
 * Fuzzy matching for the `like` operator (ADR 0049): the extension it needs, an index per searchable text dimension
 * (ADR 0099), and the condition the query engine puts straight into a query, so PostgreSQL can use the index.
 */
export interface Matcher {
  readonly name: string;
  /** The extension the matcher needs, installed into sys by migrate() on every run (issue #140). */
  readonly extension: string;
  /** The index on one column, which table() adds to the table's own indexes, so drizzle-kit writes and drops it. */
  index(table: string, column: ExtraConfigColumn): IndexBuilder;
  condition(column: SQLWrapper, term: string): SQL;
  /** Settings the condition relies on, for the caller's open transaction only; run before a query that uses it. */
  prepare?(tx: Queryable): Promise<void>;
}

// One wrong letter in the middle of a 7-letter word scores 5/11 (0.455), of an 8-letter word 0.5; 'Fod' against
// 'Food' 0.5, 'grocries' against 'Weekly groceries at Costco' 0.583, while an unrelated word scores near 0 (ADR 0096)
const WORD_SIMILARITY_THRESHOLD = '0.45';

export const pgTrgmMatcher: Matcher = {
  name: 'pg_trgm',
  extension: 'pg_trgm',
  // Index names cannot be schema-qualified and must be unique in the schema, hence the table in the name
  index: (table, column) => index(`${table}_${column.name}_trgm`).using('gin', column.op('sys.gin_trgm_ops')),
  // Word similarity: the term against the best-matching run of words in the column, so a typo in one word of a long
  // description still matches. The column stays on the left, where the GIN index serves %>. The term is a bound
  // parameter and %> is not LIKE, so % and _ in a term are plain characters
  condition: (column, term) => sql`${column} OPERATOR(sys.%>) ${term}`,
  // Pinned for the transaction, so the server's default (0.6) never decides what matches
  prepare: async (tx) => {
    await tx.execute(pgSql`SELECT set_config('pg_trgm.word_similarity_threshold', ${WORD_SIMILARITY_THRESHOLD}, true)`);
  },
};

/** The one selection line: swapping the matcher means a new Matcher here; schema sync rewrites the indexes. */
export const matcher: Matcher = pgTrgmMatcher;

/** The extensions every tenant's migrations need; the migration job and test tenants pass them to migrate(). */
export const REQUIRED_EXTENSIONS: readonly string[] = [matcher.extension];

/**
 * The columns `like` filters directly: the table's own text dimensions marked `searchable` (ADR 0099). A reference is
 * matched through its referenced table's value column, which that table marks; a uuid has no text to match. A mark
 * on any other column is refused, so it never goes unindexed unnoticed.
 */
export function matchColumns(table: PgTable): PgColumn[] {
  // A table the helpers did not define has no options, so nothing in it is marked
  const record = findRecord(table);
  if (record === undefined) {return [];}
  const marked = columnRoles(table).filter((info) => record.columns[info.key]?.searchable === true);
  const matched = marked.filter((info) => {
    const type = info.column.getSQLType();
    return info.role === 'dimension' && info.value === undefined && (type === 'text' || type.startsWith('varchar'));
  });
  const refused = marked.filter((info) => !matched.includes(info)).map((info) => info.column.name);
  if (refused.length > 0) {
    throw new TypeError(`${record.domain.name}.${record.name}: searchable needs a text dimension that is not a reference, not ${refused.join(', ')}`);
  }
  return matched.map((info) => info.column);
}
