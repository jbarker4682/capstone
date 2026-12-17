import { z } from 'zod';
import { auditAction } from './audit.ts';
import { rowRef, rowValue } from './result.ts';

/** One visible column a change touched, with values resolved as a list shows them (category `Food`, never its key). */
const historyChange = z.strictObject({ column: z.string().min(1), before: rowValue, after: rowValue });

/** One change to one record, as `recordHistory` and `changesSince` return it (contracts/data-access.md). */
export const historyEvent = z.strictObject({
  at: z.iso.datetime({ offset: true }),
  kind: auditAction,
  /** The acting user's display name. */
  by: z.string().min(1),
  ref: rowRef,
  changes: z.array(historyChange),
});
export type HistoryEvent = z.infer<typeof historyEvent>;
