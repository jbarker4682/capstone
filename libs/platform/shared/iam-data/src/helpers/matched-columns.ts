import { is } from 'drizzle-orm';
import { getTableConfig, PgTable } from 'drizzle-orm/pg-core';
import { isChangeTable } from './history.ts';
import { matchColumns } from './matcher.ts';

/**
 * Each record table among a package's exports, as `schema.name`, with the columns the matcher indexes: plain data,
 * so a consumer without Drizzle (the whole-schema checks, T054) can compare it with the installed catalog.
 */
export function matchedColumns(exported: Record<string, unknown>): { table: string; columns: string[] }[] {
  return Object.values(exported)
    .filter((value): value is PgTable => is(value, PgTable) && !isChangeTable(value))
    .map((table) => {
      const { schema, name } = getTableConfig(table);
      return { table: `${schema ?? 'public'}.${name}`, columns: matchColumns(table).map((column) => column.name) };
    });
}
