import { randomBytes, randomUUID } from 'node:crypto';
import { LOCAL_USER_ID, withDataContext } from 'platform-shared-iam-data';
import { sql } from 'platform-shared-postgres';
import { a2uiServerMessage, answerEvent, errorEvent } from 'runtime-agnostic-chat-contracts';
import type { AuditEvent } from 'runtime-agnostic-shared-data-contracts';
import { z } from 'zod';
import { createRateLimiter } from '../../src/api/rate-limit.ts';
import type { TurnsRouteOptions } from '../../src/api/turns.ts';
import {
  badPlan,
  callTool,
  chatTenant,
  done,
  hang,
  parseEvents,
  planOf,
  postTurn,
  RESULT,
  scripted,
  scriptedTools,
  serveTurns,
  SURFACE_OPTIONS,
  tablePlan,
  type ChatServer,
  type ChatTenant,
} from './chat-server.ts';

let chat: ChatTenant;

beforeAll(async () => {
  chat = await chatTenant();
});

afterAll(() => chat.close());

async function withServer<T>(server: Promise<ChatServer>, work: (url: URL) => Promise<T>): Promise<T> {
  const started = await server;
  try {
    return await work(started.url);
  } finally {
    await started.close();
  }
}

const PROMPT = { prompt: 'Show my expenses' };

const tablesOf = (events: readonly AuditEvent[]) => events.map((event) => event.table).sort();
const turnEvents = (events: readonly AuditEvent[]) => events.filter((event) => event.table === 'turns');
const stepOutcomes = (events: readonly AuditEvent[]) =>
  events
    .filter((event) => event.table === 'agent_steps')
    .sort((a, b) => Number(a.values['step_number']) - Number(b.values['step_number']))
    .map((event) => event.values['validation_outcome']);

/** Waits until `check` holds; the turn is written after the client leaves, so its row comes later. */
async function eventually<T>(read: () => Promise<T>, check: (value: T) => boolean, timeoutMs = 5000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await read();
    if (check(value) || Date.now() > deadline) return value;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

test('an answered turn streams progress, then its answer, after every row is written with the turn trace', async () => {
  const { status, events } = await withServer(serveTurns(chat, { model: scripted([callTool(), done, tablePlan]) }), (url) => postTurn(url, PROMPT));
  expect(status).toBe(200);
  expect(events.map((item) => item.event)).toEqual(['progress', 'progress', 'progress', 'progress', 'answer']);
  const answer = answerEvent.parse(events.at(-1)?.data);
  expect(answer.turn.messages.length).toBeGreaterThan(0);

  const trail = await chat.trail({ conversationId: answer.conversation.id });
  expect(tablesOf(trail)).toEqual(['agent_steps', 'agent_steps', 'agent_steps', 'conversations', 'tool_calls', 'turn_results', 'turns']);
  expect(trail.find((event) => event.table === 'conversations')?.action).toBe('created');
  // One trace for the whole turn: its rows and the conversation's change row (FR-018)
  expect(new Set(trail.map((event) => event.traceId)).size).toBe(1);
});

test('an invalid plan gets one retry with its issues, and the turn answers', async () => {
  const model = scripted([callTool(), done, badPlan, tablePlan]);
  const { events } = await withServer(serveTurns(chat, { model }), (url) => postTurn(url, PROMPT));
  const answer = answerEvent.parse(events.at(-1)?.data);
  const trail = await chat.trail({ conversationId: answer.conversation.id });
  expect(stepOutcomes(trail)).toEqual([null, null, 'invalid', 'valid']);
});

test('a plan invalid twice fails the turn, which is still recorded', async () => {
  const { events } = await withServer(serveTurns(chat, { model: scripted([callTool(), done, badPlan, badPlan]) }), (url) => postTurn(url, PROMPT));
  const failed = errorEvent.parse(events.at(-1)?.data);
  expect(failed.turn.status).toBe('failed');
  const trail = await chat.trail({ conversationId: failed.conversation.id });
  expect(turnEvents(trail).map((event) => event.values['reason'])).toEqual(['invalid_plan']);
});

test.each([
  ['a whitespace-only prompt', '   '],
  ['a prompt over the limit', 'x'.repeat(21)],
])('%s gets 400 invalid_prompt and writes nothing', async (_label, prompt) => {
  const before = await chat.trail({ userId: LOCAL_USER_ID });
  const reply = await withServer(serveTurns(chat, { model: scripted([]), promptMaxLength: 20 }), (url) => postTurn(url, { prompt }));
  expect([reply.status, reply.json]).toEqual([400, { error: 'invalid_prompt' }]);
  expect((await chat.trail({ userId: LOCAL_USER_ID })).length).toBe(before.length);
});

test('a body that does not fit the request gets 400 invalid_input naming no field, and writes nothing', async () => {
  const before = await chat.trail({ userId: LOCAL_USER_ID });
  const reply = await withServer(serveTurns(chat, { model: scripted([]) }), (url) => postTurn(url, { ...PROMPT, conversationId: 'not-a-uuid' }));
  expect([reply.status, reply.json]).toEqual([400, { error: 'invalid_input' }]);
  expect((await chat.trail({ userId: LOCAL_USER_ID })).length).toBe(before.length);
});

test('a model slower than MODEL_TIMEOUT_MS gives timed_out and an error event', async () => {
  const { events } = await withServer(serveTurns(chat, { model: scripted([hang]), modelTimeoutMs: 50 }), (url) => postTurn(url, PROMPT));
  expect(errorEvent.parse(events.at(-1)?.data).turn.status).toBe('timed_out');
});

test('a data service slower than MODEL_TIMEOUT_MS gives timed_out without waiting for it', async () => {
  // Setup only the turn's own signal can end, as a stalled data service would hold it
  const dataTools: TurnsRouteOptions['dataTools'] = (_signing, signal) =>
    new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
  const { events } = await withServer(serveTurns(chat, { model: scripted([]), modelTimeoutMs: 50, dataTools }), (url) => postTurn(url, PROMPT));
  expect(errorEvent.parse(events.at(-1)?.data).turn.status).toBe('timed_out');
});

test('a client that leaves mid-turn leaves an aborted turn behind', async () => {
  await withServer(serveTurns(chat, { model: scripted([callTool(), done, tablePlan, hang]) }), async (url) => {
    const first = answerEvent.parse((await postTurn(url, PROMPT)).events.at(-1)?.data);
    const leave = new AbortController();
    const reply = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...PROMPT, conversationId: first.conversation.id }),
      signal: leave.signal,
    });
    const reader = reply.body?.getReader();
    if (reader === undefined) throw new Error('the reply has no body');
    // Leave once the turn has started, while the model is still thinking
    let text = '';
    while (parseEvents(text).length === 0) {
      const chunk = await reader.read();
      if (chunk.done) break;
      text += new TextDecoder().decode(chunk.value);
    }
    leave.abort();
    const trail = await eventually(
      () => chat.trail({ conversationId: first.conversation.id }),
      (events) => turnEvents(events).length === 2,
    );
    expect(turnEvents(trail).map((event) => event.values['status']).sort()).toEqual(['aborted', 'answered']);
  });
});

test('a turn over the rate limit gets 429 before any stream, and neither the model nor the database is reached', async () => {
  const before = turnEvents(await chat.trail({ userId: LOCAL_USER_ID })).length;
  // One token that never refills; the script holds one turn's replies, so a second model call would fail the turn
  const limiter = createRateLimiter({ capacity: 1, refillPerSecond: 0 });
  const [first, second] = await withServer(serveTurns(chat, { model: scripted([callTool(), done, tablePlan]), limiter }), async (url) => [
    await postTurn(url, PROMPT),
    await postTurn(url, PROMPT),
  ]);

  expect(first?.events.at(-1)?.event).toBe('answer');
  expect([second?.status, second?.json, second?.events]).toEqual([429, { error: 'rate_limit_exceeded' }, []]);
  expect(turnEvents(await chat.trail({ userId: LOCAL_USER_ID })).length).toBe(before + 1);
});

test('an unknown conversation gets 404', async () => {
  const reply = await withServer(serveTurns(chat, { model: scripted([]) }), (url) => postTurn(url, { ...PROMPT, conversationId: randomUUID() }));
  expect([reply.status, reply.json]).toEqual([404, { error: 'not_found' }]);
});

test('running out of steps with no data fails the turn as no_data', async () => {
  const tools = scriptedTools({ outcome: 'refused', content: 'expenses: no such column' });
  const model = scripted([callTool(), callTool()]);
  const { events } = await withServer(serveTurns(chat, { model, tools, agentMaxSteps: 2 }), (url) => postTurn(url, PROMPT));
  const failed = errorEvent.parse(events.at(-1)?.data);
  const trail = await chat.trail({ conversationId: failed.conversation.id });
  expect(turnEvents(trail).map((event) => event.values['reason'])).toEqual(['no_data']);
});

test('a turn the database refuses leaves no rows and sends no answer', async () => {
  // A result id can't repeat (the loop keys results by it), so the bundle check is failed with an empty one instead
  const unnamed = { ...RESULT, resultId: '' };
  const tools = scriptedTools({ outcome: 'ok', content: JSON.stringify(unnamed), result: unnamed });
  const plan = planOf({ outcome: 'answered', title: 'Your expenses', components: [{ component: 'DataTable', resultId: '' }] });
  const before = await chat.trail({ userId: LOCAL_USER_ID });
  // The stream had started, so the server cuts it rather than leave the client waiting (server.ts): no answer comes
  await expect(withServer(serveTurns(chat, { model: scripted([callTool(), done, plan]), tools }), (url) => postTurn(url, PROMPT))).rejects.toThrow('terminated');
  expect((await chat.trail({ userId: LOCAL_USER_ID })).length).toBe(before.length);
});

describe('Forms (#222)', () => {
  const action = [...SURFACE_OPTIONS.actions.keys()][0] ?? '';
  const formPlan = (name: string) =>
    planOf({ outcome: 'answered', title: 'Add an expense', components: [{ component: 'DataTable', resultId: RESULT.resultId }, { component: 'Form', action: name }] });
  const componentsOf = (messages: readonly unknown[]) =>
    messages.flatMap((message) => {
      const parsed = a2uiServerMessage.parse(message);
      return 'updateComponents' in parsed ? parsed.updateComponents.components.map((item) => item.component) : [];
    });

  test('a turn answers with a Form for an offered action: the live answer holds it, the stored turn does not', async () => {
    const { events } = await withServer(serveTurns(chat, { model: scripted([callTool(), done, formPlan(action)]) }), (url) => postTurn(url, { prompt: 'Add an expense' }));
    const answer = answerEvent.parse(events.at(-1)?.data);
    expect(componentsOf(answer.turn.messages)).toEqual(['Column', 'DataTable', 'Form']);

    const context = { userId: LOCAL_USER_ID, appId: 'platform-chat-app', appVersion: '0.0.1', traceId: randomBytes(16).toString('hex') };
    const [stored] = await withDataContext(chat.chatApp, context, (tx) =>
      tx.query(sql`SELECT messages FROM chat.turns WHERE id = ${answer.turn.id}::uuid`, (row) => z.object({ messages: z.array(z.unknown()) }).parse(row).messages),
    );
    expect(componentsOf(stored ?? [])).toEqual(['Column', 'DataTable']);
  });

  test('a Form naming an action that is not offered is refused, and the turn fails as invalid_plan', async () => {
    const model = scripted([callTool(), done, formPlan('deleteExpense'), formPlan('deleteExpense')]);
    const { events } = await withServer(serveTurns(chat, { model }), (url) => postTurn(url, { prompt: 'Delete an expense' }));
    const failed = errorEvent.parse(events.at(-1)?.data);
    const trail = await chat.trail({ conversationId: failed.conversation.id });
    expect(turnEvents(trail).map((event) => event.values['reason'])).toEqual(['invalid_plan']);
  });
});
