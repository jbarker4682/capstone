import { getTableName } from 'drizzle-orm';
import type { ValueSchema } from 'platform-shared-iam-data/schema';
import type { Queryable } from 'platform-shared-postgres';
import { expenses } from '../schema/index.ts';
import { QueryRefusedError } from './errors.ts';
import { planFor } from './list.ts';
import { addRecord, checkedValues, softDeleteRecord, updateRecord, type RecordValues } from './record-commands.ts';
import { decodeRowRef } from './row-ref.ts';
import type { DatasetRow } from './row-by-key.ts';

/** What "today" means for a command: the caller's time zone (its `TIME_ZONE` setting; no library default) and clock. */
export interface CommandOptions {
  /** An IANA time zone name, e.g. `America/New_York`. */
  readonly timeZone: string;
  /** The clock, for tests; the current time when left out. */
  readonly now?: Date;
}

const plan = planFor(getTableName(expenses));

/**
 * The expense value schema (contracts/data-access.md), derived from the schema module, so its rules exist once.
 * "Not after today" is the one rule added in code, since it depends on the clock.
 */
export const expenseValues: ValueSchema = plan.values;

/** Today's date in `timeZone` as `YYYY-MM-DD`. */
export function today(timeZone: string, now: Date): string {
  let format: Intl.DateTimeFormat;
  try {
    format = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
  } catch {
    throw new TypeError('timeZone must be an IANA time zone name, like America/New_York');
  }
  const parts = new Map(format.formatToParts(now).map((part) => [part.type, part.value]));
  return `${parts.get('year') ?? ''}-${parts.get('month') ?? ''}-${parts.get('day') ?? ''}`;
}

// ISO dates compare as text in date order
function notAfterToday(values: RecordValues, options: CommandOptions): void {
  const spentOn = values['spentOn'];
  if (typeof spentOn === 'string' && spentOn > today(options.timeZone, options.now ?? new Date())) {
    throw new QueryRefusedError(plan.name, 'values.spentOn', 'after-today', 'spentOn must not be after today');
  }
}

/** Adds an expense for the acting user and returns the stored row as `{ ref, values }`. */
export async function addExpense(tx: Queryable, values: unknown, options: CommandOptions): Promise<DatasetRow> {
  const checked = checkedValues(plan, expenseValues, values);
  notAfterToday(checked, options);
  return addRecord(tx, plan, checked);
}

/**
 * Changes the given values of one of the acting user's live expenses and returns the row; at least one value. An
 * unknown, another user's, or soft-deleted row is a `NotFoundError`.
 */
export async function updateExpense(tx: Queryable, ref: string, values: unknown, options: CommandOptions): Promise<DatasetRow> {
  const key = decodeRowRef(plan, ref);
  const checked = checkedValues(plan, expenseValues.partial(), values);
  if (Object.values(checked).every((value) => value === undefined)) {
    throw new QueryRefusedError(plan.name, 'values', 'no-values', 'values must name at least one column to change', [...plan.writable.keys()]);
  }
  notAfterToday(checked, options);
  return updateRecord(tx, plan, key, checked);
}

/** Soft-deletes one of the acting user's live expenses; an unknown, another user's, or deleted row is a `NotFoundError`. */
export async function softDeleteExpense(tx: Queryable, ref: string): Promise<void> {
  await softDeleteRecord(tx, plan, decodeRowRef(plan, ref));
}
