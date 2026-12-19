import { randomUUID } from 'node:crypto';
import { sql, type SQL } from 'drizzle-orm';
import { QueryBuilder } from 'drizzle-orm/pg-core';
import { asText, QueryRefusedError, rawRow, rowFields, toRow, type DatasetPlan } from 'platform-shared-iam-data';
import { run, type Queryable } from 'platform-shared-postgres';
import { datasetQuery, type RowsResult } from 'runtime-agnostic-shared-data-contracts';
import { z, type ZodType } from 'zod';
import { datasetNames, datasetPlan } from './datasets.ts';
import { columnFor, prepareFilters, whereClause } from './filters.ts';
import { checkPageSize, decodeCursor, encodeCursor, keysetCondition, MAX_PAGE_SIZE, orderBy, queryHash, type OrderTerm } from './paging.ts';

export interface ReadOptions {
  /** Caps `page.size`; default 200 (contracts/data-access.md). */
  readonly maxPageSize?: number;
}

/** The input as the contract's query, or a refusal naming the first field that does not fit. */
export function parseQuery<T>(schema: ZodType<T>, input: unknown): T {
  const parsed = schema.safeParse(input);
  if (parsed.success) {return parsed.data;}
  const dataset = typeof input === 'object' && input !== null && 'dataset' in input && typeof input.dataset === 'string' ? input.dataset : 'query';
  const field = parsed.error.issues[0]?.path.map(String).join('.') ?? 'query';
  throw new QueryRefusedError(dataset, field || 'query', 'malformed-query', `${field || 'the query'} does not have the expected shape`);
}

export function planFor(name: string): DatasetPlan {
  const plan = datasetPlan(name);
  if (plan === undefined) {throw new QueryRefusedError(name, 'dataset', 'unknown-dataset', 'is not a dataset', datasetNames());}
  return plan;
}

const countRow = z.object({ n: z.number() });

/**
 * One page of a dataset's rows (FR-053, FR-055, FR-057): every column, operator, and sort checked against the
 * metadata before SQL; references selected, filtered, and sorted by their value; ordered by the requested sort, then
 * `created_at`, then the primary key; keyset paging; soft-deleted rows left out. Runs in the caller's transaction.
 */
export async function listDataset(tx: Queryable, input: unknown, options: ReadOptions = {}): Promise<RowsResult> {
  const query = parseQuery(datasetQuery, input);
  const plan = planFor(query.dataset);
  checkPageSize(plan.name, query.page.size, options.maxPageSize ?? MAX_PAGE_SIZE);
  const where = whereClause(plan, query.filters);

  const terms: OrderTerm[] = query.sort.map((key, index) => ({
    expr: sql`${columnFor(plan, `sort[${index}]`, key.column).expr}`,
    direction: key.direction,
  }));
  const sorted = new Set(query.sort.map((key) => key.column));
  if (!sorted.has('createdAt')) {terms.push({ expr: sql`${plan.createdAt}`, direction: 'asc' });}
  terms.push({ expr: sql`${plan.primaryKey}`, direction: 'asc' });

  const hash = queryHash('rows', { dataset: query.dataset, filters: query.filters, sort: query.sort });
  const conditions = [where];
  if (query.page.after !== null) {
    conditions.push(keysetCondition(terms, decodeCursor(plan.name, query.page.after, hash, terms.length)));
  }

  const { columns, fields } = rowFields(plan);
  const ordered: Record<string, SQL.Aliased> = { ...fields };
  terms.forEach((term, index) => {
    ordered[`o${index}`] = asText(term.expr).as(`o${index}`);
  });

  const qb = new QueryBuilder();
  let page = qb.select(ordered).from(plan.table).$dynamic();
  let count = qb.select({ n: sql`count(*)::integer`.as('n') }).from(plan.table).$dynamic();
  for (const join of plan.joins) {
    page = page.leftJoin(join.table, join.on);
    count = count.leftJoin(join.table, join.on);
  }
  const pageWhere = conditions.filter((item) => item !== undefined);
  await prepareFilters(tx, query.filters);
  const [counted] = await run(tx, where === undefined ? count : count.where(where), (row) => countRow.parse(row));
  const found = await run(
    tx,
    page
      .where(pageWhere.length === 0 ? undefined : sql.join(pageWhere, sql` AND `))
      .orderBy(...orderBy(terms))
      .limit(query.page.size + 1),
    (row) => rawRow.parse(row),
  );

  const rows = found.slice(0, query.page.size);
  const last = rows.at(-1);
  const more = found.length > query.page.size && last !== undefined;
  return {
    kind: 'rows',
    resultId: randomUUID(),
    query,
    columns: columns.map((column) => column.meta),
    rows: rows.map((row) => toRow(columns, row)),
    totalRows: counted?.n ?? 0,
    nextCursor: more ? encodeCursor(hash, terms.map((_term, index) => textOf(last[`o${index}`]))) : null,
    asOf: new Date().toISOString(),
  };
}

export function textOf(value: string | number | null | undefined): string | null {
  return value === undefined || value === null ? null : String(value);
}
