import { getTableColumns, sql } from 'drizzle-orm';
import type { PgTable } from 'drizzle-orm/pg-core';
import { withRequestContext } from 'platform-shared-logging';
import { run, type Database, type Queryable } from 'platform-shared-postgres';
import { checkActionRules, formatDefault, ruleMessages, todayIn } from 'runtime-agnostic-shared-data-contracts';
import { checkedContext, openDataContext, type RequestContext } from './context.ts';
import { insertSchema, type ValueSchema } from './helpers/index.ts';
import { actionEntry, type ActionEntry } from './helpers/records.ts';
import { datasetPlanOf, type DatasetPlan } from './operations/datasets.ts';
import { QueryRefusedError } from './operations/errors.ts';
import { insertRow } from './operations/insert-row.ts';
import { addRecord, checkedInsertValues, checkedValues, type RecordValues } from './operations/record-commands.ts';
import type { DatasetRow } from './operations/row-by-key.ts';

/** One named action of a unit of work and the values the caller sends for it. */
export interface UnitOfWorkOperation {
  readonly action: string;
  readonly values: unknown;
}

/** An operation named an action no loaded schema module declares; refused before any SQL. */
export class UnknownActionError extends Error {
  readonly action: string;

  constructor(action: string) {
    super(`unknown action ${action}`);
    this.name = 'UnknownActionError';
    this.action = action;
  }
}

/** An operation resolved and checked: the group it runs under and the write it makes. */
interface Step {
  readonly group: string;
  readonly write: (tx: Queryable) => Promise<DatasetRow | undefined>;
}

// Built from the schema once per table, as fin-data builds its dataset plans once
const plans = new WeakMap<PgTable, DatasetPlan>();
const insertSchemas = new WeakMap<PgTable, ValueSchema>();

function planOf(table: PgTable): DatasetPlan {
  const known = plans.get(table);
  if (known !== undefined) {return known;}
  const plan = datasetPlanOf(table);
  plans.set(table, plan);
  return plan;
}

function insertSchemaOf(table: PgTable): ValueSchema {
  const known = insertSchemas.get(table);
  if (known !== undefined) {return known;}
  const schema = insertSchema(table);
  insertSchemas.set(table, schema);
  return schema;
}

/** The trace columns a system row carries, from the request context, for the columns the table has. */
function traceValues(table: PgTable, context: RequestContext): Readonly<Record<string, string>> {
  const columns = getTableColumns(table);
  return {
    ...('traceId' in columns ? { traceId: context.traceId } : {}),
    ...('spanId' in columns && context.spanId !== undefined ? { spanId: context.spanId } : {}),
  };
}

/**
 * The action's rules, in the request's time zone (UTC when it names none, as the `<table>_validate` trigger falls
 * back), refused as `checkedValues` refuses a value: by the first field, before any SQL.
 */
function checkRules(plan: DatasetPlan, entry: ActionEntry, values: RecordValues, context: RequestContext): void {
  const refusals = checkActionRules(entry.rules, values, { today: todayIn(context.timeZone ?? 'UTC', new Date()) });
  const [first] = Object.entries(refusals);
  if (first !== undefined) {
    const [field, descriptor] = first;
    throw new QueryRefusedError(plan.name, `values.${field}`, 'action-rule', `${field} ${formatDefault(descriptor, ruleMessages)}`, [], descriptor);
  }
}

function stepOf(entry: ActionEntry, values: unknown, context: RequestContext): Step {
  if (entry.kind === 'create') {
    const plan = planOf(entry.table);
    const checked = checkedValues(plan, plan.values, values);
    checkRules(plan, entry, checked, context);
    return { group: entry.group, write: (tx) => addRecord(tx, plan, checked) };
  }
  const row = { ...checkedInsertValues(entry.table, insertSchemaOf(entry.table), values), ...traceValues(entry.table, context) };
  return {
    group: entry.group,
    write: async (tx) => {
      await insertRow(tx, entry.table, row);
      return undefined;
    },
  };
}

// SET takes no parameters, so the group is a quoted identifier; it comes only from the action registry, whose names
// table() holds to ^[a-z][a-z0-9_]*$
async function setRole(tx: Queryable, group: string): Promise<void> {
  await run(tx, sql`SET LOCAL ROLE ${sql.identifier(group)}`, () => undefined);
}

async function resetRole(tx: Queryable): Promise<void> {
  await run(tx, sql`SET LOCAL ROLE NONE`, () => undefined);
}

/**
 * Runs named actions, from any domains, in one transaction on `db`, each under its own writer group, so they all
 * commit or none do (ADR 0070). `db` is a pool whose login may switch to each item's group: the orchestrator login for
 * a unit across domains, or a service login for actions of its own group alone. The context, every action name, and
 * every item's values and action rules are checked before connecting. The user and app check runs under the first item's group, since the orchestrator login
 * holds no table privileges itself. Each item switches to its group and back to the login after it; when an item
 * fails, the error propagates and the rollback ends the switch, so no later statement hides the error. Returns one
 * entry per operation, in order: the stored row of a `create`, undefined for a `system-create`.
 */
export function withUnitOfWork(
  db: Database,
  context: RequestContext,
  operations: readonly UnitOfWorkOperation[],
): Promise<readonly (DatasetRow | undefined)[]> {
  const valid = checkedContext(context);
  const entries = operations.map(({ action }) => {
    const entry = actionEntry(action);
    if (entry === undefined) {throw new UnknownActionError(action);}
    return entry;
  });
  const steps = entries.map((entry, index) => stepOf(entry, operations[index]?.values, valid));
  const [first] = steps;
  if (first === undefined) {throw new TypeError('a unit of work needs at least one operation');}
  return withRequestContext(valid.traceId, () =>
    db.transaction(async (tx) => {
      await setRole(tx, first.group);
      await openDataContext(tx, valid);
      await resetRole(tx);
      const rows: (DatasetRow | undefined)[] = [];
      for (const step of steps) {
        await setRole(tx, step.group);
        rows.push(await step.write(tx));
        await resetRole(tx);
      }
      return rows;
    }),
  );
}
