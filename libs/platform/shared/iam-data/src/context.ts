import { withRequestContext } from 'platform-shared-logging';
import { setSettings, sql, type Database, type Queryable } from 'platform-shared-postgres';
import { z } from 'zod';

// The same rules migrate() applies to its identity (platform-shared-postgres migrate.ts), kept apart because each
// library checks its own input before any SQL (data-model.md "Validation rules")
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const APP_ID = /^[a-z][a-z0-9-]*$/;
const SEMVER = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
// W3C trace context: lowercase hex, not all zero
const TRACE_ID = /^(?!0{32})[0-9a-f]{32}$/;
const SPAN_ID = /^(?!0{16})[0-9a-f]{16}$/;
// An IANA zone name starts with a letter; Intl also takes offsets such as +01:00, which are not names
const ZONE_NAME_START = /^[A-Za-z]/;

/** Whether `Intl` knows `zone` as a time zone name; it throws a RangeError for one it does not. */
function isTimeZoneName(zone: string): boolean {
  if (!ZONE_NAME_START.test(zone)) {return false;}
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone: zone }).resolvedOptions().timeZone !== '';
  } catch {
    return false;
  }
}

/** Who and what a unit of work runs for (FR-047); the triggers read it to fill identity columns and change rows. */
export const requestContext = z.object({
  userId: z.string().regex(UUID),
  appId: z.string().regex(APP_ID),
  appVersion: z.string().regex(SEMVER),
  traceId: z.string().regex(TRACE_ID),
  spanId: z.string().regex(SPAN_ID).optional(),
  /** The caller's IANA time zone (`Europe/Paris`), for rules that compare a date with the caller's today (ADR 0070). */
  timeZone: z.string().refine(isTimeZoneName).optional(),
});

export type RequestContext = z.infer<typeof requestContext>;

/** A request context that is malformed or names an unknown or soft-deleted user or app. Names the field, never its value. */
export class RequestContextError extends Error {
  readonly field: string;

  constructor(field: string, reason: string) {
    super(`request context ${field} ${reason}`);
    this.name = 'RequestContextError';
    this.field = field;
  }
}

/** The context as the schema checks it, or a `RequestContextError` naming the first bad field, before any SQL. */
export function checkedContext(context: RequestContext): RequestContext {
  const result = requestContext.safeParse(context);
  if (result.success) {return result.data;}
  const [issue] = result.error.issues;
  throw new RequestContextError(String(issue?.path[0] ?? 'context'), 'is malformed');
}

const known = z.object({ user_ok: z.boolean(), app_ok: z.boolean() });

/**
 * Checks that the user and app exist and are not soft-deleted, then sets the context for the open transaction only.
 * Two round trips. Internal: `withDataContext` and `withUnitOfWork` call it with a checked context.
 */
export async function openDataContext(tx: Queryable, context: RequestContext): Promise<void> {
  const { userId, appId, appVersion, traceId, spanId, timeZone } = context;
  const [found] = await tx.query(
    sql`SELECT
      EXISTS (SELECT 1 FROM iam.users WHERE id = ${userId}::uuid AND deleted_at IS NULL) AS user_ok,
      EXISTS (SELECT 1 FROM iam.apps WHERE id = ${appId} AND deleted_at IS NULL) AS app_ok`,
    (row) => known.parse(row),
  );
  if (found?.user_ok !== true) {throw new RequestContextError('userId', 'names no current user');}
  if (found.app_ok !== true) {throw new RequestContextError('appId', 'names no current app');}
  await setSettings(tx, {
    'ctx.user_id': userId,
    'ctx.app_id': appId,
    'ctx.app_version': appVersion,
    'ctx.trace_id': traceId,
    ...(spanId === undefined ? {} : { 'ctx.span_id': spanId }),
    ...(timeZone === undefined ? {} : { 'ctx.time_zone': timeZone }),
  });
}

/**
 * Runs `work` in one transaction for `context`: checks the user and app exist and are not soft-deleted, sets the
 * context for that transaction only, then runs it, all inside the logging context so every line carries the trace
 * id. Two round trips before the work's own queries. A malformed context is refused before connecting; an unknown
 * user or app rolls the transaction back before `work` runs.
 */
export function withDataContext<T>(db: Database, context: RequestContext, work: (tx: Queryable) => Promise<T>): Promise<T> {
  const valid = checkedContext(context);
  return withRequestContext(valid.traceId, () =>
    db.transaction(async (tx) => {
      await openDataContext(tx, valid);
      return work(tx);
    }),
  );
}
