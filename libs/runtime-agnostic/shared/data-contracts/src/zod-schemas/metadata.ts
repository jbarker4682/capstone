import { z } from 'zod';
import { ACTION_RULE_KINDS } from '../constants.ts';
import { constraintsFitType } from '../functions/constraints-fit-type.ts';
import {
  aggregate,
  columnRole,
  columnType,
  datePart,
  fieldConstraints,
  filterOperator,
  measureUnit,
  type Aggregate,
  type ColumnType,
  type DatePart,
  type MeasureUnit,
} from './field-constraints.ts';

const visibleRole = columnRole.exclude(['key', 'internal']);

const NUMBERS: readonly ColumnType[] = ['decimal', 'integer'];
const TIMES: readonly ColumnType[] = ['date', 'timestamp'];

/**
 * A column's summary options fit its type, as its constraints do: a sum, an average or a unit only for numbers, a
 * date part only for dates and times. A client builds queries and labels from these, so a mismatch would offer one
 * that cannot run.
 */
function summaryFitsType(
  column: { readonly type: ColumnType; readonly group: boolean | readonly DatePart[]; readonly aggregates: readonly Aggregate[]; readonly measure: MeasureUnit | null },
  context: z.RefinementCtx,
): void {
  const fails = (path: string, what: string) => context.addIssue({ code: 'custom', path: [path], message: `${what} does not apply to a ${column.type} column` });
  if (Array.isArray(column.group) && !TIMES.includes(column.type)) {
    fails('group', 'a date part');
  }
  for (const fn of column.aggregates) {
    if ((fn === 'sum' || fn === 'avg') && !NUMBERS.includes(column.type)) {
      fails('aggregates', fn);
    }
  }
  if (column.measure !== null && !NUMBERS.includes(column.type)) {
    fails('measure', 'a unit');
  }
}

/**
 * One visible column of a dataset as plain data (contracts/schema-dsl.md "Metadata"). No label text: `messageKey`
 * names the column's label, which the UI formats from the domain's messages (#328). A reference is listed under its
 * own key with the referenced value column's type and value set.
 */
export const columnMetadata = z.strictObject({
  key: z.string().min(1),
  /** The label's message key, set by the schema helpers: `data.<dataset>.<column>`, or `data.audit.<column>`. */
  messageKey: z.string().min(1),
  role: visibleRole,
  type: columnType,
  filters: z.array(filterOperator),
  sortable: z.boolean(),
  group: z.union([z.boolean(), z.array(datePart).min(1)]),
  aggregates: z.array(aggregate),
  /**
   * The value set: an inline list or a lookup's declared values; null for an open set such as user names. Each value is
   * non-empty and listed once, since a Form uses it as its choice's id.
   */
  values: z.array(z.string().min(1)).min(1).refine((items) => new Set(items).size === items.length, 'a value set lists each value once').nullable(),
  measure: measureUnit.nullable(),
  pii: z.literal('possible').nullable(),
  constraints: fieldConstraints,
}).superRefine((column, context) => {
  constraintsFitType(column, context);
  summaryFitsType(column, context);
});
export type ColumnMetadata = z.infer<typeof columnMetadata>;

/**
 * A check a column `CHECK` cannot make, declared on an action (ADR 0069): `maxDate` with `today` refuses a date after
 * today in the owner's time zone, which changes every day.
 */
export const actionRule = z.strictObject({
  field: z.string().min(1),
  kind: z.literal(ACTION_RULE_KINDS[0]),
  bound: z.literal('today'),
});
export type ActionRule = z.infer<typeof actionRule>;

/**
 * A published action as plain data: the model names it in a Form, and the browser builds the Form from its fields.
 * Only `create` is published; a `system-create` action is server code's own and never listed (ADR 0070). The field
 * keys are the dataset's writable columns.
 */
export const actionMetadata = z.strictObject({
  name: z.string().min(1),
  kind: z.literal('create'),
  fieldKeys: z.array(z.string().min(1)).min(1),
  rules: z.array(actionRule),
});
export type ActionMetadata = z.infer<typeof actionMetadata>;

/**
 * One dataset as `describe_datasets` lists it: its visible columns, the actions that write it, and whether its rows
 * keep a change history (a change table), which a client may then offer per row.
 */
export const datasetMetadata = z.strictObject({
  columns: z.array(columnMetadata),
  actions: z.array(actionMetadata),
  history: z.boolean(),
});
export type DatasetMetadata = z.infer<typeof datasetMetadata>;
