import { sql } from 'drizzle-orm';
import { run, type Queryable } from 'platform-shared-postgres';
import { z } from 'zod';
import { agentSteps } from '../schema/index.ts';

const countRow = z.object({ n: z.number().int().nonnegative() });

export interface ModelCallsTodayOptions {
  /** The moment whose local day is counted; a parameter, so tests never depend on the time of day. */
  readonly now: Date;
  /** The IANA time zone whose midnight starts the day, e.g. America/New_York. */
  readonly timeZone: string;
}

/**
 * The acting user's model calls since midnight of `now`'s day in `timeZone`: one `chat.agent_steps` row each, whatever
 * its outcome. Row-level security keeps the count to that user (the daily model-call cap, ADR 0093).
 */
export async function modelCallsToday(tx: Queryable, { now, timeZone }: ModelCallsTodayOptions): Promise<number> {
  const dayStart = sql`(date_trunc('day', ${now.toISOString()}::timestamptz AT TIME ZONE ${timeZone}) AT TIME ZONE ${timeZone})`;
  const [row] = await run(tx, sql`SELECT count(*)::integer AS "n" FROM ${agentSteps} WHERE ${agentSteps.createdAt} >= ${dayStart}`, (raw) => countRow.parse(raw));
  return row?.n ?? 0;
}
