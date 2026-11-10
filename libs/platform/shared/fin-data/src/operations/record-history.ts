import { sql, type SQL } from 'drizzle-orm';
import { QueryBuilder, type PgColumn } from 'drizzle-orm/pg-core';
import { run, type Queryable } from 'platform-shared-postgres';
import { auditAction, historyEvent, type HistoryEvent } from 'runtime-agnostic-shared-data-contracts';
import { z } from 'zod';
import type { DatasetPlan, ValueReference, WritableColumn } from './datasets.ts';
import { parseQuery, planFor } from './list.ts';
import { asText, rawRow, wireValue, type RawRow } from './row-by-key.ts';
import { decodeRowRef, encodeRowRef } from './row-ref.ts';

const historyQuery = z.strictObject({ dataset: z.string().min(1), ref: z.string() });
const changesQuery = z.strictObject({ dataset: z.string().min(1), since: z.iso.datetime({ offset: true }) });

// A stored key as its value, among every row of the referenced table: a later soft delete keeps an old event's label
function referenced(reference: ValueReference, key: SQL): SQL {
  return sql`(SELECT ${reference.value} FROM ${reference.table} WHERE ${reference.key}::text = ${key})`;
}

/**
 * One data column from a change row's image (every column as text, keyed by column name), encoded as a list shows
 * it: a reference by its value, a timestamp as ISO with an offset, anything else as stored.
 */
function imageValue(plan: DatasetPlan, column: WritableColumn, image: PgColumn): SQL {
  const stored = sql`(${image} ->> ${column.column.name})`;
  if (column.reference !== undefined) return referenced(column.reference, stored);
  return plan.columns.get(column.key)?.meta.type === 'timestamp' ? asText(sql`${stored}::timestamptz`) : stored;
}

const eventRow = z.object({ r: z.string(), kind: auditAction, at: z.string(), by: z.string() });

function toEvent(plan: DatasetPlan, data: readonly WritableColumn[], row: RawRow): HistoryEvent {
  const { r, kind, at, by } = eventRow.parse(row);
  const changes = data.flatMap((column, index) => {
    const meta = plan.columns.get(column.key)?.meta;
    if (meta === undefined) return [];
    const before = wireValue(meta, row[`b${index}`] ?? null);
    const after = wireValue(meta, row[`a${index}`] ?? null);
    return before === after ? [] : [{ column: column.key, before, after }];
  });
  return historyEvent.parse({ at, kind, by, ref: encodeRowRef(r), changes });
}

/**
 * Change events in time order, each listing the data columns (dimensions and measures) it changed; the event's `at`
 * and `by` say when and who. Row-level security on the change table limits them to the acting user's records, so
 * these run on a login granted only reads (`fin_reader`).
 */
async function events(tx: Queryable, plan: DatasetPlan, where: SQL): Promise<HistoryEvent[]> {
  const changes = plan.changes;
  const data = [...plan.writable.values()];
  const fields: Record<string, SQL.Aliased> = {
    r: sql`${changes.recordId}::text`.as('r'),
    kind: sql`${changes.kind}`.as('kind'),
    at: asText(changes.createdAt).as('at'),
    // Qualified with the change table: inside the reference subquery a bare column would resolve to the profile's own created_by_user_id
    by: referenced(plan.actor, sql`${changes}.${sql.identifier(changes.createdByUserId.name)}::text`).as('by'),
  };
  data.forEach((column, index) => {
    fields[`b${index}`] = imageValue(plan, column, changes.before).as(`b${index}`);
    fields[`a${index}`] = imageValue(plan, column, changes.after).as(`a${index}`);
  });
  const query = new QueryBuilder()
    .select(fields)
    .from(changes)
    .where(where)
    .orderBy(sql`${changes.createdAt} ASC`, sql`${changes.id} ASC`);
  const rows = await run(tx, query, (row) => rawRow.parse(row));
  return rows.map((row) => toEvent(plan, data, row));
}

/**
 * A record's history (contracts/data-access.md): its created, updated, and soft-deleted events, values resolved
 * (category `Food` → `Transport`). Another user's record, or one with no history, gives an empty list, so the answer
 * never tells whether another user's record exists.
 */
export async function recordHistory(tx: Queryable, input: unknown): Promise<HistoryEvent[]> {
  const query = parseQuery(historyQuery, input);
  const plan = planFor(query.dataset);
  const key = decodeRowRef(plan, query.ref);
  return events(tx, plan, sql`${plan.changes.recordId} = ${key}`);
}

/** Every event of the acting user's records in the dataset after `since`: what changed since the last snapshot. */
export async function changesSince(tx: Queryable, input: unknown): Promise<HistoryEvent[]> {
  const query = parseQuery(changesQuery, input);
  const plan = planFor(query.dataset);
  return events(tx, plan, sql`${plan.changes.createdAt} > ${query.since}`);
}
