import { sql, type SQL } from 'drizzle-orm';
import { QueryBuilder, type PgColumn } from 'drizzle-orm/pg-core';
import { run, type Queryable } from 'platform-shared-postgres';
import type { ColumnMetadata, RowsResult } from 'runtime-agnostic-shared-data-contracts';
import { z } from 'zod';
import type { DatasetColumn, DatasetPlan } from './datasets.ts';
import { encodeRowRef } from './row-ref.ts';

/** One row of a dataset as reads and commands return it. */
export type DatasetRow = RowsResult['rows'][number];

/** A value as text exactly as stored: ISO dates and timestamps, decimals digit for digit (never through a JS number). */
export function asText(expr: SQL | PgColumn): SQL {
  return sql`(to_jsonb(${expr}) #>> '{}')`;
}

const cell = z.union([z.string(), z.number(), z.null()]);
export const rawRow = z.record(z.string(), cell);
export type RawRow = z.infer<typeof rawRow>;

/** An integer column's text as a JSON number when it is safe, as the wire encoding says; other types stay text. */
export function wireValue(meta: ColumnMetadata, value: string | number | null): string | number | null {
  if (meta.type !== 'integer' || typeof value !== 'string') {return value;}
  const number = Number(value);
  return Number.isSafeInteger(number) ? number : value;
}

/** The select fields of a row: `k`, the primary key as text, and `v<i>`, each visible column's value as text. */
export function rowFields(plan: DatasetPlan): { readonly columns: DatasetColumn[]; readonly fields: Record<string, SQL.Aliased> } {
  const columns = [...plan.columns.values()];
  const fields: Record<string, SQL.Aliased> = { k: sql`${plan.primaryKey}::text`.as('k') };
  columns.forEach((column, index) => {
    fields[`v${index}`] = asText(column.expr).as(`v${index}`);
  });
  return { columns, fields };
}

/** A selected row as the result's `{ ref, values }`: only visible columns, references by value, no labels. */
export function toRow(columns: readonly DatasetColumn[], row: RawRow): DatasetRow {
  return {
    ref: encodeRowRef(String(row['k'])),
    values: Object.fromEntries(columns.map((column, index) => [column.key, wireValue(column.meta, row[`v${index}`] ?? null)])),
  };
}

/**
 * The row with this primary key as `{ ref, values }`, or undefined when the acting user cannot see it or it is
 * soft-deleted. A writer's read policy keeps soft-deleted rows (critique R3-C3), so they are left out here.
 */
export async function rowByKey(tx: Queryable, plan: DatasetPlan, key: string): Promise<DatasetRow | undefined> {
  const { columns, fields } = rowFields(plan);
  let query = new QueryBuilder().select(fields).from(plan.table).$dynamic();
  for (const join of plan.joins) {query = query.leftJoin(join.table, join.on);}
  const conditions = [sql`${plan.primaryKey} = ${key}`];
  if (plan.deletedAt !== undefined) {conditions.push(sql`${plan.deletedAt} IS NULL`);}
  const [found] = await run(tx, query.where(sql.join(conditions, sql` AND `)).limit(1), (row) => rawRow.parse(row));
  return found === undefined ? undefined : toRow(columns, found);
}
