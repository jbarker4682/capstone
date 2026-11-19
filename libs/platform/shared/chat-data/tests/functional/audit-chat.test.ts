import { getTableName } from 'drizzle-orm';
import { LOCAL_USER_ID, SYSTEM_AUDIT_USER_ID, withDataContext } from 'platform-shared-iam-data';
import type { Queryable } from 'platform-shared-postgres';
import { auditChat, recordTurn, turnEvents } from '../../src/index.ts';
import { as, chatTestTenant, newTurn, recordEvent, traceId, turnEvent, type ChatTestTenant } from './chat-test-tenant.ts';

let chat: ChatTestTenant;
let first: ReturnType<typeof newTurn>;
let second: ReturnType<typeof newTurn>;
// The user's submit of a Form of the first turn, written later in the same trace, as the action route writes it
let submitted: ReturnType<typeof turnEvent>;

/** The trail as the audit app reads it: as audit_rdr_grp, in the audit job's own context. */
function trail(query: unknown) {
  const context = { userId: SYSTEM_AUDIT_USER_ID, appId: 'platform-audit-app', appVersion: '0.1.0', traceId: traceId() };
  return withDataContext(chat.auditor, context, (tx: Queryable) => auditChat(tx, query));
}

/** Every record of a turn bundle and its turn events, by its table, the way the audit trail names them. */
function recordsOf(bundle: ReturnType<typeof newTurn>, events: readonly ReturnType<typeof turnEvent>[] = []): string[] {
  return [
    `conversations ${bundle.conversation.id}`,
    `turns ${bundle.turn.id}`,
    ...bundle.agentSteps.map((row) => `agent_steps ${row.id}`),
    ...bundle.toolCalls.map((row) => `tool_calls ${row.id}`),
    ...bundle.turnResults.map((row) => `turn_results ${row.id}`),
    ...events.map((row) => `${getTableName(turnEvents)} ${row.id}`),
  ].sort();
}

const named = (events: { table: string; recordId: string }[]) => events.map((event) => `${event.table} ${event.recordId}`).sort();

beforeAll(async () => {
  chat = await chatTestTenant();
  first = newTurn();
  second = newTurn();
  submitted = turnEvent(first.turn.id, first.turn.traceId);
  await as(chat.chatApp, LOCAL_USER_ID, (tx) => recordTurn(tx, first), first.turn.traceId);
  await as(chat.chatApp, LOCAL_USER_ID, (tx) => recordTurn(tx, second), second.turn.traceId);
  await as(chat.chatApp, LOCAL_USER_ID, recordEvent(submitted), first.turn.traceId);
});

afterAll(() => chat.close());

test('by trace: every record the turn wrote, the turn without a span', async () => {
  const events = await trail({ traceId: first.turn.traceId });
  expect(named(events)).toEqual(recordsOf(first, [submitted]));
  expect(events.find((event) => event.table === 'turns')?.spanId).toBeNull();
  expect(events.every((event) => event.action === 'created')).toBe(true);
});

test('by conversation: that conversation and its turns only, not the same user other conversation', async () => {
  const events = await trail({ conversationId: first.conversation.id });
  expect(named(events)).toEqual(recordsOf(first, [submitted]));
});

test('by user: both conversations', async () => {
  const events = await trail({ userId: LOCAL_USER_ID });
  expect(named(events)).toEqual([...recordsOf(first, [submitted]), ...recordsOf(second)].sort());
});
