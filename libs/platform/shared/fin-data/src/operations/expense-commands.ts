import { getTableName } from 'drizzle-orm';
import {
  addRecord,
  checkedValues,
  decodeRowRef,
  QueryRefusedError,
  softDeleteRecord,
  updateRecord,
  type DatasetRow,
  type RecordValues,
} from 'platform-shared-iam-data';
import { datasetMetadata, type ValueSchema } from 'platform-shared-iam-data/schema';
import type { Queryable } from 'platform-shared-postgres';
import { checkActionRules, formatDefault, RULE_MESSAGES, todayIn } from 'runtime-agnostic-shared-data-contracts';
import { expenses } from '../schema/index.ts';
import { planFor } from './list.ts';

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
 * "Not after today" depends on the clock, so it is an action rule (`addExpense`'s), checked below.
 */
export const expenseValues: ValueSchema = plan.values;

// The rules of every action the table publishes; the validate trigger applies them to every write, so the commands do
const rules = datasetMetadata(expenses).actions.flatMap((action) => action.rules);

// The first field a rule refuses, refused before SQL as a bad value is, with the rule's own refusal
function notAfterToday(values: RecordValues, options: CommandOptions): void {
  const refusals = checkActionRules(rules, values, { today: todayIn(options.timeZone, options.now ?? new Date()) });
  const [first] = Object.entries(refusals);
  if (first !== undefined) {
    const [field, descriptor] = first;
    throw new QueryRefusedError(plan.name, `values.${field}`, 'action-rule', `${field} ${formatDefault(descriptor, RULE_MESSAGES)}`, [], descriptor);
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
