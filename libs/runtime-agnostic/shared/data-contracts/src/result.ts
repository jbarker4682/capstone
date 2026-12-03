import { z } from 'zod';
import { columnMetadata } from './metadata.ts';
import { datasetQuery, measure, summaryQuery } from './query.ts';

/** A row handle: the base64url of the row's primary key, unsigned, since row-level security guards access (contracts/data-access.md "Row handle"). */
export const rowRef = z.string().regex(/^[A-Za-z0-9_-]+$/);
export type RowRef = z.infer<typeof rowRef>;

/**
 * A value on the wire, encoded by its column's `type` so a client knows how to compare it: `text` and `decimal` as
 * strings (compare a decimal as a number, exactly, from the string); `date` as `YYYY-MM-DD`, or `YYYY-Www` (the ISO
 * week, such as `2026-W41`), `YYYY-MM` and `YYYY` when grouped by week, month or year (text order is date order);
 * `timestamp` as ISO with an offset; `integer` and counts as numbers. No money, date, or large integer passes through a
 * JavaScript number.
 */
export const rowValue = z.union([z.string(), z.number(), z.null()]);

const rowValues = z.record(z.string(), rowValue);

const resultFields = {
  resultId: z.uuid(),
  columns: z.array(columnMetadata),
  totalRows: z.int().nonnegative(),
  nextCursor: z.string().min(1).nullable(),
  asOf: z.iso.datetime({ offset: true }),
};

export const rowsResult = z.strictObject({
  kind: z.literal('rows'),
  query: datasetQuery,
  rows: z.array(z.strictObject({ ref: rowRef, values: rowValues })),
  ...resultFields,
});
export type RowsResult = z.infer<typeof rowsResult>;

/**
 * One measure of a group: which column and function, and its value. `sum`, `min`, `max`, and `avg` take the column's
 * type (a decimal string for money); `count` is always an integer.
 */
export const measureValue = z.strictObject({ ...measure.shape, value: rowValue });
export type MeasureValue = z.infer<typeof measureValue>;

/**
 * A group is not one record, so summary rows carry no handle. `values` holds the group columns by column key and
 * `measures` the aggregates, so no measure can clash with a column.
 */
export const summaryResult = z.strictObject({
  kind: z.literal('summary'),
  query: summaryQuery,
  rows: z.array(z.strictObject({ ref: z.null(), values: rowValues, measures: z.array(measureValue) })),
  ...resultFields,
});
export type SummaryResult = z.infer<typeof summaryResult>;

export const toolResult = z.discriminatedUnion('kind', [rowsResult, summaryResult]);
export type ToolResult = z.infer<typeof toolResult>;

/** What a model reads of a data result: never a row value (`resultShape`). */
export interface ResultShape {
  readonly resultId: string;
  readonly kind: ToolResult['kind'];
  readonly dataset: string;
  readonly columns: readonly Pick<ToolResult['columns'][number], 'key' | 'type'>[];
  readonly rowCount: number;
  readonly totalRows: number;
  readonly asOf: string;
}

/**
 * What a model reads of a data result: its id, kind, dataset, column keys and types, and counts, never a row value,
 * so text stored in a row cannot instruct the model (spec 012 threat-model.md 9). The data service's tools and the
 * eval fakes both answer with it, so evals see what production sees; the chat service renders the rows from the full
 * result.
 */
export function resultShape(result: ToolResult): ResultShape {
  return {
    resultId: result.resultId,
    kind: result.kind,
    dataset: result.query.dataset,
    columns: result.columns.map(({ key, type }) => ({ key, type })),
    rowCount: result.rows.length,
    totalRows: result.totalRows,
    asOf: result.asOf,
  };
}
