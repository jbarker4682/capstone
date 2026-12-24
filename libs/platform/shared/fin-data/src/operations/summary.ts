import { randomUUID } from 'node:crypto';
import { sql, type SQL } from 'drizzle-orm';
import { QueryBuilder } from 'drizzle-orm/pg-core';
import { asText, QueryRefusedError, rawRow, wireValue, type DatasetColumn, type DatasetPlan } from 'platform-shared-iam-data';
import { run, type Queryable } from 'platform-shared-postgres';
import { summaryQuery, type ColumnMetadata, type DatePart, type Measure, type SummaryResult } from 'runtime-agnostic-shared-data-contracts';
import { z } from 'zod';
import { columnFor, prepareFilters, whereClause } from './filters.ts';
import { parseQuery, planFor, textOf, type ReadOptions } from './list.ts';
import { checkPageSize, decodeCursor, encodeCursor, keysetCondition, MAX_PAGE_SIZE, orderBy, queryHash, type OrderTerm } from './paging.ts';

// A week is the ISO 8601 week with its ISO year (`2026-W41`), so its text sorts in date order across a year's end
const PART_FORMATS: Readonly<Record<DatePart, string>> = { week: 'IYYY-"W"IW', month: 'YYYY-MM', year: 'YYYY' };

interface Group {
  readonly column: DatasetColumn;
  readonly expr: SQL;
}

interface MeasurePlan {
  readonly measure: Measure;
  readonly column: DatasetColumn;
  readonly expr: SQL;
}

function groupOf(plan: DatasetPlan, field: string, key: { column: string; part?: DatePart | undefined }): Group {
  const column = columnFor(plan, field, key.column);
  const allowed = column.meta.group;
  if (allowed === false) {
    throw new QueryRefusedError(plan.name, field, 'not-groupable', `${column.key} can't be grouped by`, groupableColumns(plan));
  }
  if (allowed === true) {
    if (key.part !== undefined) {throw new QueryRefusedError(plan.name, field, 'part-not-allowed', `${column.key} groups by its value, without a part`);}
    return { column, expr: sql`${column.expr}` };
  }
  if (key.part === undefined) {throw new QueryRefusedError(plan.name, field, 'part-required', `${column.key} groups by part`, allowed);}
  if (!allowed.includes(key.part)) {throw new QueryRefusedError(plan.name, field, 'part-not-allowed', `${column.key} can't be grouped by that part`, allowed);}
  // The format is SQL text, not a parameter: the select list and GROUP BY would get separate parameters, which
  // PostgreSQL does not treat as one expression. It comes only from PART_FORMATS, after the part was checked
  return { column, expr: sql`to_char(${column.expr}, ${sql.raw(`'${PART_FORMATS[key.part]}'`)})` };
}

function groupableColumns(plan: DatasetPlan): string[] {
  return [...plan.columns.values()].filter((column) => column.meta.group !== false).map((column) => column.key);
}

// Sums, minimums, and maximums stay exact numeric text; averages drop trailing zeros; counts are integers
function measureOf(plan: DatasetPlan, field: string, measure: Measure): MeasurePlan {
  const column = columnFor(plan, field, measure.column);
  const expr = column.expr;
  switch (measure.fn) {
    case 'count':
      return { measure, column, expr: sql`count(${expr})::integer` };
    case 'avg':
    case 'sum':
    case 'min':
    case 'max': {
      if (!column.meta.aggregates.includes(measure.fn)) {
        throw new QueryRefusedError(plan.name, field, 'aggregate-not-allowed', `${column.key} can't be summarized with "${measure.fn}"`, [
          ...column.meta.aggregates,
          'count',
        ]);
      }
      const aggregate = sql.raw(measure.fn);
      return { measure, column, expr: measure.fn === 'avg' ? sql`trim_scale(avg(${expr}))` : sql`${aggregate}(${expr})` };
    }
  }
}

const sameMeasure = (a: Measure, b: Measure) => a.column === b.column && a.fn === b.fn;

/** A measure's metadata under its column's key: `count` is a whole number of rows, the rest keep the column's type. */
function measureColumn(item: MeasurePlan): ColumnMetadata {
  return item.measure.fn === 'count' ? { ...item.column.meta, type: 'integer', measure: null } : item.column.meta;
}

/**
 * Groups and totals of a dataset's rows (FR-057): group columns, parts, and measures checked against the metadata
 * before SQL; measures computed in SQL on numeric; group values in `values` by column key, aggregates in `measures`;
 * ordered by the requested sort, then every group column, with keyset paging over the groups.
 */
export async function summarizeDataset(tx: Queryable, input: unknown, options: ReadOptions = {}): Promise<SummaryResult> {
  const query = parseQuery(summaryQuery, input);
  const plan = planFor(query.dataset);
  checkPageSize(plan.name, query.page.size, options.maxPageSize ?? MAX_PAGE_SIZE);
  const where = whereClause(plan, query.filters);

  const groups = (query.groupBy ?? []).map((key, index) => groupOf(plan, `groupBy[${index}]`, key));
  groups.forEach((group, index) => {
    if (groups.findIndex((other) => other.column.key === group.column.key) !== index) {
      throw new QueryRefusedError(plan.name, `groupBy[${index}]`, 'duplicate', `${group.column.key} is grouped by twice`);
    }
  });
  const measures = query.measures.map((measure, index) => measureOf(plan, `measures[${index}]`, measure));
  measures.forEach((item, index) => {
    if (measures.findIndex((other) => sameMeasure(other.measure, item.measure)) !== index) {
      throw new QueryRefusedError(plan.name, `measures[${index}]`, 'duplicate', `${item.column.key} "${item.measure.fn}" is asked for twice`);
    }
  });

  // The grouped rows are a subquery s with internal aliases g0…, m0…; nothing outside this function sees them
  const s = (name: string) => sql`${sql.identifier('s')}.${sql.identifier(name)}`;
  const fields: Record<string, SQL.Aliased> = {};
  groups.forEach((group, index) => {
    fields[`g${index}`] = group.expr.as(`g${index}`);
  });
  measures.forEach((item, index) => {
    fields[`m${index}`] = item.expr.as(`m${index}`);
  });
  if (groups.length === 0 && measures.length === 0) {fields['n'] = sql`count(*)::integer`.as('n');}

  const terms: OrderTerm[] = query.sort.map((key, index) => {
    const field = `sort[${index}]`;
    if ('measure' in key) {
      const position = measures.findIndex((item) => sameMeasure(item.measure, key.measure));
      if (position === -1) {throw new QueryRefusedError(plan.name, field, 'unknown-measure', 'sorts by a measure the query does not ask for');}
      return { expr: s(`m${position}`), direction: key.direction };
    }
    const position = groups.findIndex((group) => group.column.key === key.column);
    if (position === -1) {
      throw new QueryRefusedError(plan.name, field, 'unknown-column', 'sorts by a column the query does not group by', groups.map((group) => group.column.key));
    }
    return { expr: s(`g${position}`), direction: key.direction };
  });
  // Every group column last, ascending, so the order is total and keyset paging is exact
  groups.forEach((_group, index) => {
    if (!query.sort.some((key) => !('measure' in key) && groups.findIndex((group) => group.column.key === key.column) === index)) {
      terms.push({ expr: s(`g${index}`), direction: 'asc' });
    }
  });

  const qb = new QueryBuilder();
  let inner = qb.select(fields).from(plan.table).$dynamic();
  for (const join of plan.joins) {inner = inner.leftJoin(join.table, join.on);}
  if (where !== undefined) {inner = inner.where(where);}
  if (groups.length > 0) {inner = inner.groupBy(...groups.map((group) => group.expr));}

  const hash = queryHash('summary', { dataset: query.dataset, filters: query.filters, sort: query.sort, groupBy: query.groupBy, measures: query.measures });
  const keyset = query.page.after === null ? sql`true` : keysetCondition(terms, decodeCursor(plan.name, query.page.after, hash, terms.length));
  const order = terms.length === 0 ? sql`` : sql` ORDER BY ${sql.join(orderBy(terms), sql`, `)}`;
  const selected = [
    ...groups.map((_group, index) => sql`${asText(s(`g${index}`))} AS ${sql.identifier(`g${index}`)}`),
    ...measures.map((item, index) =>
      item.measure.fn === 'count' ? sql`${s(`m${index}`)} AS ${sql.identifier(`m${index}`)}` : sql`${s(`m${index}`)}::text AS ${sql.identifier(`m${index}`)}`,
    ),
    ...terms.map((term, index) => sql`${asText(term.expr)} AS ${sql.identifier(`o${index}`)}`),
  ];

  await prepareFilters(tx, query.filters);
  const [counted] = await run(tx, sql`SELECT count(*)::integer AS n FROM (${inner}) AS s`, (row) => z.object({ n: z.number() }).parse(row));
  const found = await run(
    tx,
    sql`SELECT ${selected.length === 0 ? sql`1 AS one` : sql.join(selected, sql`, `)} FROM (${inner}) AS s WHERE ${keyset}${order} LIMIT ${query.page.size + 1}`,
    (row) => rawRow.parse(row),
  );

  const rows = found.slice(0, query.page.size);
  const last = rows.at(-1);
  const more = found.length > query.page.size && last !== undefined;
  const involved = new Map<string, ColumnMetadata>();
  for (const group of groups) {involved.set(group.column.key, group.column.meta);}
  for (const item of measures) {if (!involved.has(item.column.key)) {involved.set(item.column.key, item.column.meta);}}
  return {
    kind: 'summary',
    resultId: randomUUID(),
    query,
    columns: [...involved.values()],
    rows: rows.map((row) => ({
      ref: null,
      values: Object.fromEntries(
        groups.map((group, index) => {
          const value = row[`g${index}`] ?? null;
          // A date part's value is its text (2026-W41, 2026-10); any other group keeps its column's wire encoding
          return [group.column.key, group.column.meta.group === true ? wireValue(group.column.meta, value) : value];
        }),
      ),
      measures: measures.map((item, index) => ({
        column: item.measure.column,
        fn: item.measure.fn,
        value: wireValue(measureColumn(item), row[`m${index}`] ?? null),
      })),
    })),
    totalRows: counted?.n ?? 0,
    nextCursor: more ? encodeCursor(hash, terms.map((_term, index) => textOf(last[`o${index}`]))) : null,
    asOf: new Date().toISOString(),
  };
}
