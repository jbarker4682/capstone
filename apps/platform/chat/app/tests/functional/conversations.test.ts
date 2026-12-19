import { randomBytes, randomUUID } from 'node:crypto';
import { recordTurn } from 'platform-shared-chat-data';
import { addExpense, finDatasets, updateExpense } from 'platform-shared-fin-data';
import { LOCAL_USER_ID, withDataContext } from 'platform-shared-iam-data';
import { createLogger } from 'platform-shared-logging';
import type { Database, Queryable } from 'platform-shared-postgres';
import {
  a2uiServerMessage,
  answerEvent,
  catalogComponents,
  componentDataPath,
  errorEvent,
  getConversationResponse,
  listConversationsResponse,
  refreshTurnResponse,
  ROOT_COMPONENT_ID,
  rowHistoryResponse,
  type FormAction,
} from 'runtime-agnostic-chat-contracts';
import type { RowsResult } from 'runtime-agnostic-shared-data-contracts';
import { captureLogLines, type LogLineCapture } from 'tools-observability';
import type { DataTools } from '../../src/agent/data-tools.ts';
import {
  badPlan,
  callTool,
  chatTenant,
  done,
  planOf,
  postTurn,
  RESULT,
  scripted,
  scriptedTools,
  serveActions,
  serveChat,
  SURFACE_OPTIONS,
  tablePlan,
  type ChatTenant,
} from './chat-server.ts';

let chat: ChatTenant;

beforeAll(async () => {
  chat = await chatTenant();
});

afterAll(() => chat.close());

const APP = { appId: 'platform-chat-app', appVersion: '0.0.1' };
const as = <T>(database: Database, userId: string, work: (tx: Queryable) => Promise<T>): Promise<T> =>
  withDataContext(database, { userId, ...APP, traceId: randomBytes(16).toString('hex') }, work);

const COMMAND = { timeZone: 'America/New_York' };
const lunch = (description: string) => ({ spentOn: '2026-11-01', description, categoryId: 'Food', amount: '12.50' });

/** The tablePlan's result read now, so changes made after it count against it. */
const freshResult = (): RowsResult => ({ ...RESULT, asOf: new Date().toISOString() });
const toolsReading = (result: RowsResult): DataTools => scriptedTools({ outcome: 'ok', content: JSON.stringify(result), result });

async function withChat<T>(options: { tools: DataTools; logs?: LogLineCapture; model?: Parameters<typeof serveChat>[1]['model'] }, work: (root: URL) => Promise<T>): Promise<T> {
  const server = await serveChat(chat, {
    tools: options.tools,
    ...(options.model !== undefined && { model: options.model }),
    ...(options.logs !== undefined && { logger: createLogger({ name: 'test', level: 'info', stream: options.logs.stream }) }),
  });
  try {
    return await work(server.url);
  } finally {
    await server.close();
  }
}

/** An answered turn in a new conversation, through `POST /turns`, reading `result`. */
async function answeredTurn(result: RowsResult = freshResult()) {
  const { events } = await withChat({ tools: toolsReading(result), model: scripted([callTool(), done, tablePlan]) }, (root) =>
    postTurn(new URL('turns', root), { prompt: 'Show my expenses' }),
  );
  return answerEvent.parse(events.at(-1)?.data);
}

const call = (root: URL, path: string, method = 'GET') => fetch(new URL(path, root), { method });

async function read(root: URL, path: string, method = 'GET'): Promise<{ status: number; json: unknown }> {
  const reply = await call(root, path, method);
  const text = await reply.text();
  return { status: reply.status, json: text === '' ? undefined : JSON.parse(text) };
}

/** A conversation of the second user, written as their turn would write it. */
async function theirConversation(): Promise<string> {
  const conversationId = randomUUID();
  const turn = { id: randomUUID(), conversationId, prompt: 'Mine', status: 'refused', reason: 'out_of_scope', sectionTitle: null, presentationPlan: null, messages: [], traceId: randomBytes(16).toString('hex') };
  await as(chat.chatApp, chat.otherUser, (tx) =>
    recordTurn(tx, { conversation: { id: conversationId, title: 'Mine', titleSource: 'prompt' }, turn, agentSteps: [], toolCalls: [], turnResults: [] }),
  );
  return conversationId;
}

test('the list shows the owner’s conversations, most recent first; another owner’s reads as not found', async () => {
  const first = await answeredTurn();
  const second = await answeredTurn();
  const theirs = await theirConversation();
  await withChat({ tools: scriptedTools() }, async (root) => {
    const { conversations } = listConversationsResponse.parse((await read(root, 'conversations')).json);
    const ids = conversations.map((conversation) => conversation.id);
    expect(ids.filter((id) => id === first.conversation.id || id === second.conversation.id)).toEqual([second.conversation.id, first.conversation.id]);
    expect(ids).not.toContain(theirs);
    expect((await read(root, `conversations/${theirs}`)).status).toBe(404);
    expect((await read(root, `conversations/${theirs}`, 'DELETE')).status).toBe(404);
  });
});

test('a reopened turn is stale only after its data changed, with the snapshot time it was answered with', async () => {
  const result = freshResult();
  const answer = await answeredTurn(result);
  await withChat({ tools: scriptedTools() }, async (root) => {
    // The snapshot time as an instant: the database writes it with its own offset
    const view = (turn: { id: string; stale: boolean; asOf: string | null }) => [turn.id, turn.stale, turn.asOf === null ? null : Date.parse(turn.asOf)];
    const before = getConversationResponse.parse((await read(root, `conversations/${answer.conversation.id}`)).json);
    expect(before.turns.map(view)).toEqual([[answer.turn.id, false, Date.parse(result.asOf)]]);

    await as(chat.finWriter, LOCAL_USER_ID, (tx) => addExpense(tx, lunch(`Later ${randomUUID()}`), COMMAND));
    const after = getConversationResponse.parse((await read(root, `conversations/${answer.conversation.id}`)).json);
    expect(after.turns.map(view)).toEqual([[answer.turn.id, true, Date.parse(result.asOf)]]);
    // The saved snapshot, not live data
    expect(after.turns[0]?.messages).toEqual(answer.turn.messages);
  });
});

test('Refresh reads the data again without the model, logs its trace, and writes no chat row', async () => {
  const answer = await answeredTurn();
  const fresh = freshResult();
  const logs = captureLogLines();
  const before = await chat.trail({ conversationId: answer.conversation.id });
  const reply = await withChat({ tools: toolsReading(fresh), logs }, (root) => read(root, `turns/${answer.turn.id}/refresh`, 'POST'));

  expect(reply.status).toBe(200);
  const { turn } = refreshTurnResponse.parse(reply.json);
  expect(turn).toMatchObject({ id: answer.turn.id, prompt: answer.turn.prompt, status: 'answered', stale: false, asOf: fresh.asOf, createdAt: answer.turn.createdAt });
  expect(turn.messages.length).toBeGreaterThan(0);
  expect(await chat.trail({ conversationId: answer.conversation.id })).toEqual(before);
  expect(logs.lines().find((line) => line['message'] === 'refresh')).toMatchObject({ traceId: expect.stringMatching(/^[0-9a-f]{32}$/) });
});

test('Refresh answers 404 for an unknown or unanswered turn, and 500 when the reads fail', async () => {
  const { events } = await withChat({ tools: scriptedTools(), model: scripted([callTool(), done, badPlan, badPlan]) }, (root) =>
    postTurn(new URL('turns', root), { prompt: 'Show my expenses' }),
  );
  const failed = errorEvent.parse(events.at(-1)?.data);
  await withChat({ tools: scriptedTools() }, async (root) => {
    expect((await read(root, `turns/${randomUUID()}/refresh`, 'POST')).status).toBe(404);
    expect((await read(root, `turns/${failed.turn.id}/refresh`, 'POST')).status).toBe(404);
  });
  const answer = await answeredTurn();
  const refused = scriptedTools({ outcome: 'refused', content: 'no' });
  const reply = await withChat({ tools: refused }, (root) => read(root, `turns/${answer.turn.id}/refresh`, 'POST'));
  expect([reply.status, reply.json]).toEqual([500, { error: 'internal' }]);
});

test('delete hides the conversation, and its change row records the soft delete', async () => {
  const answer = await answeredTurn();
  await withChat({ tools: scriptedTools() }, async (root) => {
    expect(await read(root, `conversations/${answer.conversation.id}`, 'DELETE')).toEqual({ status: 204, json: undefined });
    expect((await read(root, `conversations/${answer.conversation.id}`)).status).toBe(404);
    const { conversations } = listConversationsResponse.parse((await read(root, 'conversations')).json);
    expect(conversations.map((conversation) => conversation.id)).not.toContain(answer.conversation.id);
  });
  const trail = await chat.trail({ conversationId: answer.conversation.id });
  expect(trail.filter((event) => event.table === 'conversations').map((event) => event.action)).toEqual(['created', 'soft_deleted']);
});

// The history route of one row of a dataset, under the dataset's name as the table's historySource sent it
const historyOf = (dataset: string, ref: string): string => `datasets/${dataset}/rows/${ref}/history`;

test('an expense’s history lists its changes oldest first; another owner’s, unknown, and malformed refs are not found', async () => {
  const { ref } = await as(chat.finWriter, LOCAL_USER_ID, (tx) => addExpense(tx, lunch(`Dinner ${randomUUID()}`), COMMAND));
  await as(chat.finWriter, LOCAL_USER_ID, (tx) => updateExpense(tx, ref, { amount: '14.00' }, COMMAND));
  const { ref: theirs } = await as(chat.finWriter, chat.otherUser, (tx) => addExpense(tx, lunch('Theirs'), COMMAND));
  const unknown = Buffer.from('999999999').toString('base64url');
  const malformed = 'not=a-ref';
  const logs = captureLogLines();
  await withChat({ tools: scriptedTools(), logs }, async (root) => {
    const reply = await read(root, historyOf('expenses', ref));
    expect(reply.status).toBe(200);
    const { events } = rowHistoryResponse.parse(reply.json);
    expect(events.map((event) => [event.kind, event.ref])).toEqual([
      ['created', ref],
      ['updated', ref],
    ]);
    expect(events[1]?.changes).toEqual([{ column: 'amount', before: '12.50', after: '14.00' }]);
    for (const other of [theirs, unknown, malformed]) {expect((await read(root, historyOf('expenses', other))).status).toBe(404);}
  });
  // The refusal is logged with the request's trace and its reason, never the ref the caller sent (FR-020)
  expect(logs.lines()).toContainEqual(
    expect.objectContaining({ message: 'history refused', traceId: expect.stringMatching(/^[0-9a-f]{32}$/), errorName: 'QueryRefusedError', errorCode: 'malformed-ref' }),
  );
  expect(logs.text()).not.toContain(malformed);
});

test('a row of a dataset that keeps no history, of an unknown dataset, or under an inherited name is not found', async () => {
  const { ref } = await as(chat.finWriter, LOCAL_USER_ID, (tx) => addExpense(tx, lunch(`Unkept ${randomUUID()}`), COMMAND));
  const unkept = Object.entries(finDatasets).flatMap(([name, metadata]) => (metadata.history ? [] : [name]));
  await withChat({ tools: scriptedTools() }, async (root) => {
    for (const dataset of [...unkept, `unknown${randomBytes(4).toString('hex')}`, 'constructor']) {
      expect(await read(root, historyOf(dataset, ref))).toEqual({ status: 404, json: { error: 'not_found' } });
    }
  });
});

describe('Forms in history (ADR 0069, R9-C8)', () => {
  const action = [...SURFACE_OPTIONS.actions.keys()][0] ?? '';
  // The Form is the plan's second component, so buildSurface names it c2
  const FORM = 'c2';
  const formPlan = planOf({ outcome: 'answered', title: 'Add an expense', components: [{ component: 'DataTable', resultId: RESULT.resultId }, { component: 'Form', action }] });

  async function formTurn() {
    const { events } = await withChat({ tools: toolsReading(freshResult()), model: scripted([callTool(), done, formPlan]) }, (root) =>
      postTurn(new URL('turns', root), { prompt: 'Add an expense' }),
    );
    return answerEvent.parse(events.at(-1)?.data);
  }

  async function act(turnId: string, kind: FormAction['kind'], context: Record<string, unknown>): Promise<number> {
    const server = await serveActions(chat, { tools: toolsReading(freshResult()) });
    try {
      const body = { action: { name: action, kind, surfaceId: turnId, sourceComponentId: FORM, timestamp: new Date().toISOString(), context } };
      const reply = await fetch(server.url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      return reply.status;
    } finally {
      await server.close();
    }
  }

  // What chat-page's read-surface checks before it renders (the chat app cannot import chat-page): one root, every
  // Column child a component of the surface, and no empty Column
  function shown(messages: readonly unknown[]) {
    const parsed = messages.map((message) => a2uiServerMessage.parse(message));
    const update = parsed.find((message) => 'updateComponents' in message);
    const components = update !== undefined && 'updateComponents' in update ? catalogComponents.parse(update.updateComponents.components) : [];
    const ids = new Set(components.map((item) => item.id));
    expect(components.filter((item) => item.id === ROOT_COMPONENT_ID)).toHaveLength(1);
    for (const item of components) {
      if (item.component !== 'Column') {continue;}
      expect(item.children.length).toBeGreaterThan(0);
      for (const child of item.children) {expect(ids.has(child)).toBe(true);}
    }
    const state = parsed.flatMap((message) => ('updateDataModel' in message && message.updateDataModel.path === componentDataPath(FORM, 'state') ? [message.updateDataModel.value] : []));
    return { components: components.map((item) => item.component), state: state[0] };
  }

  async function reopenedAndRefreshed(turn: { id: string }, conversationId: string) {
    return withChat({ tools: toolsReading(freshResult()) }, async (root) => {
      const saved = getConversationResponse.parse((await read(root, `conversations/${conversationId}`)).json);
      const refreshed = refreshTurnResponse.parse((await read(root, `turns/${turn.id}/refresh`, 'POST')).json);
      return [shown(saved.turns[0]?.messages ?? []), shown(refreshed.turn.messages)];
    });
  }

  test('a Form the user has not acted on reopens and refreshes as the rest of its turn', async () => {
    const answer = await formTurn();
    expect(shown(answer.turn.messages).components).toEqual(['Column', 'DataTable', 'Form']);
    for (const view of await reopenedAndRefreshed(answer.turn, answer.conversation.id)) {expect(view).toEqual({ components: ['Column', 'DataTable'], state: undefined });}
  });

  test.each<[FormAction['kind'], (context: Record<string, unknown>) => unknown]>([
    ['submit', (context) => ({ status: 'submitted', values: context })],
    ['cancel', () => ({ status: 'cancelled' })],
  ])('after a %s, the reopened and refreshed turn shows the Form read-only in that state', async (kind, expected) => {
    const answer = await formTurn();
    const context = kind === 'submit' ? lunch(`Sent ${randomUUID()}`) : {};
    expect(await act(answer.turn.id, kind, context)).toBe(200);
    for (const view of await reopenedAndRefreshed(answer.turn, answer.conversation.id)) {
      expect(view).toEqual({ components: ['Column', 'DataTable', 'Form'], state: expected(context) });
    }
  });
});
