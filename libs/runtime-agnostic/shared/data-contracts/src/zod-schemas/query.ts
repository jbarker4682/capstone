import { z } from 'zod';
import { aggregate, datePart } from './field-constraints.ts';

const columnKey = z.string().min(1);
const filterValue = z.union([z.string(), z.number()]);

/**
 * One filter per operator; which operators a column allows comes from its metadata, checked by the domain library.
 * A `range` includes its bounds unless `fromExclusive` or `toExclusive` says otherwise (#123).
 */
export const filter = z.discriminatedUnion('op', [
  z.strictObject({ column: columnKey, op: z.literal('eq'), value: filterValue }),
  z.strictObject({ column: columnKey, op: z.literal('in'), values: z.array(filterValue).min(1) }),
  z
    .strictObject({
      column: columnKey,
      op: z.literal('range'),
      from: filterValue.optional(),
      to: filterValue.optional(),
      fromExclusive: z.boolean().optional(),
      toExclusive: z.boolean().optional(),
    })
    .refine((range) => range.from !== undefined || range.to !== undefined, 'needs from, to, or both')
    .refine((range) => range.fromExclusive === undefined || range.from !== undefined, 'fromExclusive needs from')
    .refine((range) => range.toExclusive === undefined || range.to !== undefined, 'toExclusive needs to'),
  z.strictObject({ column: columnKey, op: z.literal('contains'), value: z.string().min(1) }),
  z.strictObject({ column: columnKey, op: z.literal('like'), value: z.string().min(1) }),
]);
export type Filter = z.infer<typeof filter>;

export const sortKey = z.strictObject({ column: columnKey, direction: z.enum(['asc', 'desc']) });
export type SortKey = z.infer<typeof sortKey>;

/** A replayable list query; `page.after` is the keyset cursor of the previous page, null for the first. */
export const datasetQuery = z.strictObject({
  dataset: z.string().min(1),
  filters: z.array(filter),
  sort: z.array(sortKey),
  page: z.strictObject({ size: z.int().positive(), after: z.string().min(1).nullable() }),
});
export type DatasetQuery = z.infer<typeof datasetQuery>;

export const measure = z.strictObject({ column: columnKey, fn: z.enum([...aggregate.options, 'count']) });
export type Measure = z.infer<typeof measure>;

/**
 * One group of a summary: a column key, and for a date column the part it is grouped by. How to group belongs to
 * the query, never to a key, so every key in a query and a result is a table column key.
 */
export const groupKey = z.strictObject({ column: columnKey, part: datePart.optional() });
export type GroupKey = z.infer<typeof groupKey>;

/** A summary sorts by a group column or by one of its measures. */
export const summarySortKey = z.union([
  sortKey,
  z.strictObject({ measure: measure, direction: z.enum(['asc', 'desc']) }),
]);
export type SummarySortKey = z.infer<typeof summarySortKey>;

/** A summary query; without `groupBy` it returns totals over every match (owner decision, T038). */
export const summaryQuery = datasetQuery.extend({
  sort: z.array(summarySortKey),
  groupBy: z.array(groupKey).optional(),
  measures: z.array(measure),
});
export type SummaryQuery = z.infer<typeof summaryQuery>;
