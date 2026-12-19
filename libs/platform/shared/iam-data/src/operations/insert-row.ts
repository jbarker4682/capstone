import { getTableColumns, sql } from 'drizzle-orm';
import type { PgTable } from 'drizzle-orm/pg-core';
import { run, type Queryable } from 'platform-shared-postgres';

/**
 * Inserts one row by column key. The database fills the row owner and the identity columns from the request
 * context, and row-level security refuses a row for anyone but the acting user. JSON values are sent as text and
 * cast, since the driver would turn a JavaScript array into a PostgreSQL array instead.
 */
export async function insertRow(tx: Queryable, table: PgTable, values: Readonly<Record<string, unknown>>): Promise<void> {
  const columns = getTableColumns(table);
  const entries = Object.entries(values).filter(([, value]) => value !== undefined);
  const names = sql.join(
    entries.map(([key]) => {
      const column = columns[key];
      if (column === undefined) {throw new TypeError(`no column ${key} in table`);}
      return sql.identifier(column.name);
    }),
    sql`, `,
  );
  const exprs = sql.join(
    entries.map(([key, value]) => (columns[key]?.getSQLType() === 'jsonb' ? sql`${JSON.stringify(value)}::jsonb` : sql`${value}`)),
    sql`, `,
  );
  await run(tx, sql`INSERT INTO ${table} (${names}) VALUES (${exprs})`, () => undefined);
}
