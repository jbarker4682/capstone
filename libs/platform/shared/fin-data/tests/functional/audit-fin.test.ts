import { LOCAL_USER_ID, SYSTEM_AUDIT_USER_ID, SYSTEM_DB_MIGRATE_USER_ID, withDataContext } from 'platform-shared-iam-data';
import type { Queryable } from 'platform-shared-postgres';
import { auditEvent, type AuditEvent } from 'runtime-agnostic-shared-data-contracts';
import { addExpense, auditFin, FIN_WRITER, softDeleteExpense, updateExpense } from '../../src/index.ts';
import { finTestTenant, traceId, type FinTestTenant } from './fin-test-tenant.ts';

const APP = { appId: 'platform-chat-app', appVersion: '0.1.0' };
const options = { timeZone: 'America/New_York', now: new Date('2026-11-04T15:00:00Z') };
const lunch = { spentOn: '2026-11-03', description: 'Team lunch', categoryId: 'Food', amount: '12.50' };
const traces = { added: traceId(), updated: traceId(), deleted: traceId(), other: traceId() };

let fin: FinTestTenant;
// fin's events are change rows, whose SECURITY DEFINER trigger records the group the writer's sessions start as,
// FIN_WRITER, from the role setting (ADR 0070)
/** A's expense, added, updated, and soft-deleted; B's, only added. Primary keys as text. */
let aId: string;
let bId: string;

const idOf = (ref: string) => Buffer.from(ref, 'base64url').toString('utf8');

function as<T>(userId: string, trace: string, work: (tx: Queryable) => Promise<T>): Promise<T> {
  return withDataContext(fin.writer, { userId, ...APP, traceId: trace }, work);
}

/** fin's part of a trail, read as the audit export reads it: audit_rdr_grp, in the audit app's context. */
function audit(query: unknown): Promise<AuditEvent[]> {
  const context = { userId: SYSTEM_AUDIT_USER_ID, appId: 'platform-audit-app', appVersion: '0.1.0', traceId: traceId() };
  return withDataContext(fin.auditor, context, (tx) => auditFin(tx, query));
}

const summary = (events: AuditEvent[]) => events.map((event) => [event.table, event.recordId, event.action, event.traceId]);

beforeAll(async () => {
  fin = await finTestTenant();
  const { ref } = await as(LOCAL_USER_ID, traces.added, (tx) => addExpense(tx, lunch, options));
  aId = idOf(ref);
  await as(LOCAL_USER_ID, traces.updated, (tx) => updateExpense(tx, ref, { amount: '20.00' }, options));
  await as(LOCAL_USER_ID, traces.deleted, (tx) => softDeleteExpense(tx, ref));
  bId = idOf((await as(fin.otherUser, traces.other, (tx) => addExpense(tx, lunch, options))).ref);
});

afterAll(() => fin.close());

test("by expense id: its created, updated, and soft_deleted events in time order, each with its trace and identity", async () => {
  const events = await audit({ recordId: aId });
  expect(summary(events)).toEqual([
    ['expenses', aId, 'created', traces.added],
    ['expenses', aId, 'updated', traces.updated],
    ['expenses', aId, 'soft_deleted', traces.deleted],
  ]);
  for (const event of events) {
    expect(auditEvent.parse(event)).toEqual(event);
    expect(event).toMatchObject({
      schema: 'fin',
      spanId: null,
      identity: { userId: LOCAL_USER_ID, userName: 'Local developer', ...APP, dbRole: FIN_WRITER },
    });
  }
  expect(events.map((event) => event.values['amount'])).toEqual(['12.50', '20.00', '20.00']);
  expect(events[2]?.values['deleted_at']).not.toBeNull();
});

test("by user: only that user's records, the soft-deleted one included", async () => {
  expect(summary(await audit({ userId: LOCAL_USER_ID }))).toEqual(summary(await audit({ recordId: aId })));
  expect(summary(await audit({ userId: fin.otherUser }))).toEqual([['expenses', bId, 'created', traces.other]]);
});

test("by the migration job's user: the categories' seed events", async () => {
  const events = await audit({ userId: SYSTEM_DB_MIGRATE_USER_ID });
  expect(events).toHaveLength(7);
  for (const event of events) {
    expect(event).toMatchObject({ table: 'categories', action: 'created', identity: { userName: 'Migration job' } });
  }
});

test("by trace: only the events that trace wrote", async () => {
  expect(summary(await audit({ traceId: traces.updated }))).toEqual([['expenses', aId, 'updated', traces.updated]]);
});
