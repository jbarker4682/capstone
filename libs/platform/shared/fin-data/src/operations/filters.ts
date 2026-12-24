import { and, sql, type SQL } from 'drizzle-orm';
import { QueryRefusedError, type DatasetColumn, type DatasetPlan } from 'platform-shared-iam-data';
import { matcher } from 'platform-shared-iam-data/schema';
import type { Queryable } from 'platform-shared-postgres';
import type { ColumnType, Filter } from 'runtime-agnostic-shared-data-contracts';
import { z } from 'zod';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DECIMAL = /^-?\d+(\.\d+)?$/;
const INTEGER = /^-?\d+$/;
const timestamp = z.iso.datetime({ offset: true });

const EXAMPLES: Readonly<Record<ColumnType, string>> = {
  text: 'text',
  date: 'a date like 2026-11-04',
  timestamp: 'a timestamp with an offset, like 2026-11-04T09:30:00-05:00',
  decimal: 'a decimal number, like 12.50',
  integer: 'a whole number',
};

function validDate(value: string): boolean {
  if (!DATE.test(value)) {return false;}
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value);
}

/** A filter value as a parameter of the column's type, or a refusal that names the column and the expected form. */
export function typedValue(plan: DatasetPlan, field: string, column: DatasetColumn, value: string | number): string {
  const type = column.meta.type;
  const text = typeof value === 'number' && Number.isFinite(value) ? String(value) : value;
  const ok =
    typeof text === 'string' &&
    (type === 'text' ||
      (type === 'date' && validDate(text)) ||
      (type === 'timestamp' && timestamp.safeParse(text).success) ||
      (type === 'decimal' && DECIMAL.test(text)) ||
      (type === 'integer' && INTEGER.test(text)));
  if (!ok || typeof text !== 'string') {
    throw new QueryRefusedError(plan.name, field, 'malformed-value', `${column.key} needs ${EXAMPLES[type]}`);
  }
  return text;
}

/** The column a query names, or a refusal listing the columns it may name. */
export function columnFor(plan: DatasetPlan, field: string, key: string): DatasetColumn {
  const column = plan.columns.get(key);
  if (column === undefined) {
    throw new QueryRefusedError(plan.name, field, 'unknown-column', `${field} names a column this dataset does not have`, [
      ...plan.columns.keys(),
    ]);
  }
  return column;
}

// The term is literal text: the caller's \, %, and _ match themselves
function containsPattern(term: string): string {
  return `%${term.replace(/[\\%_]/g, (character) => `\\${character}`)}%`;
}

function condition(plan: DatasetPlan, field: string, filter: Filter): SQL {
  const column = columnFor(plan, field, filter.column);
  if (!column.meta.filters.includes(filter.op)) {
    throw new QueryRefusedError(plan.name, field, 'operator-not-allowed', `${column.key} can't be filtered with "${filter.op}"`, column.meta.filters);
  }
  const expr = column.expr;
  switch (filter.op) {
    case 'eq':
      return sql`${expr} = ${typedValue(plan, field, column, filter.value)}`;
    case 'in':
      return sql`${expr} IN (${sql.join(
        filter.values.map((value) => sql`${typedValue(plan, field, column, value)}`),
        sql`, `,
      )})`;
    case 'range': {
      // Each bound is inclusive unless the filter says it is exclusive (#123)
      const bounds: SQL[] = [];
      if (filter.from !== undefined) {
        const above = filter.fromExclusive === true ? sql`>` : sql`>=`;
        bounds.push(sql`${expr} ${above} ${typedValue(plan, field, column, filter.from)}`);
      }
      if (filter.to !== undefined) {
        const below = filter.toExclusive === true ? sql`<` : sql`<=`;
        bounds.push(sql`${expr} ${below} ${typedValue(plan, field, column, filter.to)}`);
      }
      return sql.join(bounds, sql` AND `);
    }
    case 'contains':
      return sql`${expr} ILIKE ${containsPattern(filter.value)} ESCAPE '\\'`;
    case 'like':
      return matcher.condition(expr, filter.value);
  }
}

/**
 * The matcher's settings for the caller's transaction, when a filter uses it (ADR 0096); a query without `like` costs
 * no extra round trip. Run after the query is checked and before its SQL.
 */
export async function prepareFilters(tx: Queryable, filters: readonly Filter[]): Promise<void> {
  if (filters.some((filter) => filter.op === 'like')) {await matcher.prepare?.(tx);}
}

/** Every filter as one condition, soft-deleted rows left out (contracts/data-access.md); checked before any SQL. */
export function whereClause(plan: DatasetPlan, filters: readonly Filter[]): SQL | undefined {
  const conditions = filters.map((filter, index) => condition(plan, `filters[${index}]`, filter));
  if (plan.deletedAt !== undefined) {conditions.push(sql`${plan.deletedAt} IS NULL`);}
  return and(...conditions);
}
