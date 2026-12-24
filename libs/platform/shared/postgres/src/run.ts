import { is, SQL, type SQLWrapper } from 'drizzle-orm';
import { PgDialect, PgInsertBase, PgSelectQueryBuilderBase, PgUpdateBase } from 'drizzle-orm/pg-core';
import type { Queryable } from './database.ts';
import { compiledStatement } from './sql.ts';

const dialect = new PgDialect();

/** The query's SQL; anything that is not a Drizzle SQL, select, insert, or update query is refused. Internal. */
export function toSql(query: unknown): SQL {
  if (is(query, SQL)) {return query;}
  // No delete builder: stored data is never hard-deleted (constitution Principle VI)
  if (is(query, PgSelectQueryBuilderBase) || is(query, PgInsertBase) || is(query, PgUpdateBase)) {return query.getSQL();}
  throw new TypeError('run accepts only a Drizzle SQL, select, insert, or update query');
}

/**
 * Runs a query built with Drizzle's builder, compiled here with `PgDialect`: identifiers come from the schema and
 * every value is a `$n` parameter, so caller input never becomes SQL text (FR-005; spec 011 research R16).
 */
export async function run<T>(tx: Queryable, query: SQL | SQLWrapper, parse: (row: unknown) => T): Promise<T[]> {
  const compiled = dialect.sqlToQuery(toSql(query));
  return tx.query(compiledStatement(compiled.sql, compiled.params), parse);
}
