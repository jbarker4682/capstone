import { getTableColumns, is, sql, type SQL } from 'drizzle-orm';
import { getTableConfig, PgTable, QueryBuilder, type PgColumn } from 'drizzle-orm/pg-core';
import { run, type Queryable } from 'platform-shared-postgres';
import { auditEvent, type AuditEvent } from 'runtime-agnostic-shared-data-contracts';
import { z } from 'zod';
import { isChangeTable, recordTableOf } from './history.ts';
import { columnByKey, recordInfo } from './table.ts';

const TRACE_ID = /^[0-9a-f]{32}$/;

/** What an audit trail is for: one record (by its id as text), one user, or one trace (contracts/cli.md). */
export const auditQuery = z.union([
  z.strictObject({ recordId: z.string().min(1) }),
  z.strictObject({ userId: z.uuid() }),
  z.strictObject({ traceId: z.string().regex(TRACE_ID) }),
]);
export type AuditQuery = z.infer<typeof auditQuery>;

const FIELDS = ['recordId', 'userId', 'traceId'];

/** A malformed audit query. Names the field, never its value. */
export class AuditQueryError extends Error {
  readonly field: string;

  constructor(field: string) {
    super(`audit query ${field} is malformed`);
    this.name = 'AuditQueryError';
    this.field = field;
  }
}

function checked(input: unknown): AuditQuery {
  const result = auditQuery.safeParse(input);
  if (result.success) return result.data;
  const keys = typeof input === 'object' && input !== null ? Object.keys(input) : [];
  const [key] = keys;
  throw new AuditQueryError(keys.length === 1 && key !== undefined && FIELDS.includes(key) ? key : 'query');
}

/** The profiles table's user id and display name, which name each event's user. */
export interface AuditProfiles {
  readonly userId: PgColumn;
  readonly displayName: PgColumn;
}

/** A domain's exported tables, among other exports, and where its events' user names come from. */
export interface AuditSource {
  readonly tables: Record<string, unknown>;
  readonly profiles: AuditProfiles;
}

// The change row's id orders events written in the same instant; it is not part of the event
const eventRow = z.object({ id: z.string(), event: z.unknown() });

function whereFor(query: AuditQuery, changes: PgTable, record: PgTable): SQL {
  const recordId = columnByKey(changes, 'recordId');
  if ('recordId' in query) return sql`${recordId}::text = ${query.recordId}`;
  if ('traceId' in query) return sql`${columnByKey(changes, 'traceId')} = ${query.traceId}`;
  // A user's records are those whose created_by, updated_by, or deleted_by user is that user (FR-054)
  const actors = Object.values(getTableColumns(record)).filter((column) => column.name.endsWith('_by_user_id'));
  const matches = sql.join(
    actors.map((column) => sql`${column} = ${query.userId}::uuid`),
    sql` OR `,
  );
  return sql`${recordId} IN (SELECT ${recordInfo(record).primaryKey} FROM ${record} WHERE ${matches})`;
}

async function eventsOf(tx: Queryable, changes: PgTable, profiles: AuditProfiles, query: AuditQuery) {
  const record = recordTableOf(changes);
  const { schema, name } = getTableConfig(record);
  const column = (key: string) => columnByKey(changes, key);
  const profileTable = profiles.displayName.table;
  // Drizzle leaves columns unqualified in a one-table select, so inside the subquery the change row's user would
  // resolve to the profiles table's own created_by_user_id; the change table's full name keeps it the change row's
  const actor = sql`${changes}.${sql.identifier(column('createdByUserId').name)}`;
  // Every value as text: timestamps as ISO with an offset, the image's values as stored (AuditValue has no numbers)
  const event = sql`jsonb_build_object(
    'at', to_jsonb(${column('createdAt')}) #>> '{}',
    'schema', ${schema ?? 'public'}::text,
    'table', ${name}::text,
    'recordId', ${column('recordId')}::text,
    'action', ${column('kind')},
    'identity', jsonb_build_object(
      'userId', ${column('createdByUserId')}::text,
      'userName', (SELECT ${profiles.displayName} FROM ${profileTable} WHERE ${profiles.userId} = ${actor}),
      'appId', ${column('createdByAppId')},
      'appVersion', ${column('createdByAppVersion')},
      'dbRole', ${column('createdByDbRole')}
    ),
    'traceId', ${column('traceId')},
    'spanId', ${column('spanId')},
    'values', ${column('after')}
  )`;
  const select = new QueryBuilder()
    .select({ id: sql`${column('id')}::text`.as('id'), event: event.as('event') })
    .from(changes)
    .where(whereFor(query, changes, record));
  const rows = await run(tx, select, (row) => eventRow.parse(row));
  // A missing profile leaves userName null, which the event schema refuses rather than dropping the event
  return rows.map((row) => ({ id: BigInt(row.id), table: name, event: auditEvent.parse(row.event) }));
}

/**
 * One domain's part of an audit trail (contracts/data-access.md "trail reader"): an event per change row of every
 * change table among the domain's exports, soft-deleted records included, in time order. Each domain calls it with
 * its own tables, so no domain reads another's records; the audit app composes the parts.
 */
export async function auditDomain(tx: Queryable, source: AuditSource, input: unknown): Promise<AuditEvent[]> {
  const query = checked(input);
  const changeTables = Object.values(source.tables).filter((value): value is PgTable => is(value, PgTable) && isChangeTable(value));
  const found = [];
  for (const changes of changeTables) found.push(...(await eventsOf(tx, changes, source.profiles, query)));
  found.sort((a, b) => {
    const byTime = Date.parse(a.event.at) - Date.parse(b.event.at);
    if (byTime !== 0) return byTime;
    if (a.table !== b.table) return a.table < b.table ? -1 : 1;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
  return found.map((entry) => entry.event);
}
