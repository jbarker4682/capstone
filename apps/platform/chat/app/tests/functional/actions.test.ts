import { randomBytes, randomUUID } from 'node:crypto';
import { recordTurn, softDeleteConversation } from 'platform-shared-chat-data';
import { finDatasets } from 'platform-shared-fin-data';
import { LOCAL_USER_ID, withDataContext } from 'platform-shared-iam-data';
import { createLogger } from 'platform-shared-logging';
import { sql, type Database } from 'platform-shared-postgres';
import { componentDataPath, postActionResponse, type A2uiServerMessage, type FormAction, type PresentationPlan } from 'runtime-agnostic-chat-contracts';
import {
  fieldMessageKeys,
  fieldRefusal,
  fieldSchema,
  ruleMessageKeys,
  type ColumnMetadata,
  type MessageDescriptor,
  type RowsResult,
  type SummaryResult,
  type ToolResult,
} from 'runtime-agnostic-shared-data-contracts';
import { captureLogLines, type LogLineCapture } from 'tools-observability';
import { z } from 'zod';
import { buildSurface, measureKey } from '../../src/a2ui/build-surface.ts';
import { historySurface } from '../../src/a2ui/history-surface.ts';
import type { DataTools } from '../../src/agent/data-tools.ts';
import { RECORD_TURN_EVENT } from '../../src/api/actions.ts';
import { chatTenant, serveActions, SURFACE_OPTIONS, type ChatServer, type ChatTenant } from './chat-server.ts';

let chat: ChatTenant;

beforeAll(async () => {
  chat = await chatTenant();
});

afterAll(() => chat.close());

const hex = (bytes: number): string => randomBytes(bytes).toString('hex');
const APP = { appId: 'platform-chat-app', appVersion: '0.0.1' };

// The surface the seeded turn shows: a Form for the published action, then the table and the card its replay updates
// (ids c1, c2, c3)
const FORM = 'c1';
const TABLE = 'c2';
const CARD = 'c3';
const COLUMNS = finDatasets['expenses']?.columns ?? [];
const ACTION = finDatasets['expenses']?.actions[0]?.name ?? '';

function rowsResult(description: string, amount: string): RowsResult {
  return {
    kind: 'rows',
    resultId: randomUUID(),
    query: { dataset: 'expenses', filters: [], sort: [], page: { size: 20, after: null } },
    columns: [...COLUMNS],
    rows: [{ ref: 'r1', values: { description, amount } }],
    totalRows: 1,
    nextCursor: null,
    asOf: new Date().toISOString(),
  };
}

function totalsResult(sum: string, count: number): SummaryResult {
  return {
    kind: 'summary',
    resultId: randomUUID(),
    query: { dataset: 'expenses', filters: [], sort: [], page: { size: 20, after: null }, measures: [{ column: 'amount', fn: 'sum' }, { column: 'amount', fn: 'count' }] },
    columns: [...COLUMNS],
    rows: [{ ref: null, values: {}, measures: [{ column: 'amount', fn: 'sum', value: sum }, { column: 'amount', fn: 'count', value: count }] }],
    totalRows: 1,
    nextCursor: null,
    asOf: new Date().toISOString(),
  };
}

/** Tools that answer the replay with fresh results, each under its own new result id, as the MCP service would. */
function replayTools(fresh: { readonly rows: RowsResult; readonly totals: SummaryResult }): DataTools {
  return {
    list: async () => [],
    call: async (name) => {
      const result: ToolResult = name === 'query_dataset' ? fresh.rows : fresh.totals;
      return { outcome: 'ok', content: JSON.stringify(result), result };
    },
    close: async () => undefined,
  };
}

const anyTools = (): DataTools => replayTools({ rows: rowsResult('x', '1.00'), totals: totalsResult('1.00', 1) });

interface Seeded {
  readonly turnId: string;
  readonly conversationId: string;
}

/** An answered turn of `owner` with a Form, a table, and a card, written as `POST /turns` writes one. */
async function seedTurn(owner: string): Promise<Seeded> {
  const turnId = randomUUID();
  const conversationId = randomUUID();
  const stepId = randomUUID();
  const ids = { traceId: hex(16), spanId: hex(8) };
  const rows = rowsResult('Earlier lunch', '9.00');
  const totals = totalsResult('9.00', 1);
  const plan: Extract<PresentationPlan, { outcome: 'answered' }> = {
    outcome: 'answered',
    title: 'Your expenses',
    components: [
      { component: 'Form', action: ACTION },
      { component: 'DataTable', resultId: rows.resultId },
      { component: 'Card', resultId: totals.resultId },
    ],
  };
  const surface = buildSurface(turnId, plan, new Map<string, ToolResult>([rows, totals].map((result) => [result.resultId, result])), SURFACE_OPTIONS);
  if (!surface.ok) {throw new Error(surface.issues.join('; '));}
  const call = (toolName: string, resultId: string) => ({
    id: randomUUID(),
    agentStepId: stepId,
    turnId,
    toolName,
    arguments: { dataset: 'expenses' },
    outcome: 'ok',
    resultId,
    errorCode: null,
    durationMs: 1,
    ...ids,
  });
  // As bundleOf stores it: no live Form
  const messages = historySurface(surface.messages, plan, [], turnId, SURFACE_OPTIONS);
  const bundle = {
    conversation: { id: conversationId, title: plan.title, titleSource: 'agent' },
    turn: { id: turnId, conversationId, prompt: 'Add an expense', status: 'answered', reason: null, sectionTitle: null, presentationPlan: plan, messages, traceId: ids.traceId },
    agentSteps: [
      {
        id: stepId,
        turnId,
        stepNumber: 1,
        provider: 'fake',
        model: 'fake-model',
        messagesSent: [],
        rawReply: null,
        toolCallsRequested: null,
        validationOutcome: null,
        validationErrors: null,
        durationMs: 1,
        ...ids,
      },
    ],
    toolCalls: [call('query_dataset', rows.resultId), call('aggregate_dataset', totals.resultId)],
    turnResults: [],
  };
  await withDataContext(chat.chatApp, { userId: owner, ...APP, traceId: ids.traceId }, (tx) => recordTurn(tx, bundle));
  return { turnId, conversationId };
}

const category = COLUMNS.find((column) => column.key === 'categoryId')?.values?.[0] ?? '';
const valid = (description: string) => ({ spentOn: '2026-11-01', description, categoryId: category, amount: '12.50' });

interface Post {
  readonly kind?: FormAction['kind'];
  readonly name?: string;
  readonly sourceComponentId?: string;
}

async function postAction(url: URL, surfaceId: string, context: Record<string, unknown>, post: Post = {}) {
  const action = { name: post.name ?? ACTION, kind: post.kind ?? 'submit', surfaceId, sourceComponentId: post.sourceComponentId ?? FORM, timestamp: new Date().toISOString(), context };
  const reply = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action }) });
  return { status: reply.status, json: z.unknown().parse(await reply.json()) };
}

const changeRow = z.object({ kind: z.string(), traceId: z.string() });

/** The owner's expense change rows for expenses with this description, as the owner can read them. */
function changesOf(description: string) {
  return withDataContext(chat.finReader, { userId: LOCAL_USER_ID, ...APP, traceId: hex(16) }, (tx) =>
    tx.query(
      sql`SELECT c.kind, c.trace_id AS "traceId" FROM fin.expense_changes c JOIN fin.expenses e ON e.id = c.expense_id
        WHERE e.description = ${description}`,
      (row) => changeRow.parse(row),
    ),
  );
}

function expensesOf(description: string) {
  return withDataContext(chat.finReader, { userId: LOCAL_USER_ID, ...APP, traceId: hex(16) }, (tx) =>
    tx.query(sql`SELECT e.id::text AS "id" FROM fin.expenses e WHERE e.description = ${description}`, (row) => z.object({ id: z.string() }).parse(row)),
  );
}

const eventRow = z.object({ componentId: z.string(), kind: z.string(), actionName: z.string(), payload: z.unknown(), traceId: z.string() });

/** The turn's events, as the owner's chat login reads them. */
function eventsOf(turnId: string) {
  return withDataContext(chat.chatApp, { userId: LOCAL_USER_ID, ...APP, traceId: hex(16) }, (tx) =>
    tx.query(
      sql`SELECT component_id AS "componentId", kind, action_name AS "actionName", payload, trace_id AS "traceId"
        FROM chat.turn_events WHERE turn_id = ${turnId}::uuid`,
      (row) => eventRow.parse(row),
    ),
  );
}

async function withActions<T>(options: { tools: DataTools; orchestrator?: Database; logs?: LogLineCapture }, work: (url: URL) => Promise<T>): Promise<T> {
  const logger = options.logs === undefined ? undefined : createLogger({ name: 'test', level: 'info', stream: options.logs.stream });
  const server: ChatServer = await serveActions(chat, {
    tools: options.tools,
    ...(options.orchestrator !== undefined && { orchestrator: options.orchestrator }),
    ...(logger !== undefined && { logger }),
  });
  try {
    return await work(server.url);
  } finally {
    await server.close();
  }
}

function dataAt(messages: readonly A2uiServerMessage[], path: string): unknown {
  return messages.find((message) => 'updateDataModel' in message && message.updateDataModel.path === path);
}

const stateOf = (messages: readonly A2uiServerMessage[]): unknown => dataAt(messages, componentDataPath(FORM, 'state'));

const logged = (logs: LogLineCapture, message: string) => logs.lines().find((line) => line['message'] === message);

test('a submit saves the expense, its change row and the turn event with one trace, and returns the Form state and the replayed data', async () => {
  const { turnId } = await seedTurn(LOCAL_USER_ID);
  const description = `Lunch ${hex(4)}`;
  const fresh = { rows: rowsResult(description, '12.50'), totals: totalsResult('21.50', 2) };
  const logs = captureLogLines();
  const context = valid(description);
  const reply = await withActions({ tools: replayTools(fresh), logs }, (url) => postAction(url, turnId, context));

  expect(reply.status).toBe(200);
  const { messages } = postActionResponse.parse(reply.json);
  // Only data changes: the components stay as the turn sent them
  expect(messages.every((message) => 'updateDataModel' in message)).toBe(true);
  expect(stateOf(messages)).toMatchObject({ updateDataModel: { surfaceId: turnId, value: { status: 'submitted', values: context } } });
  const rows = fresh.rows.rows.map((row) => ({ ...row.values, ref: row.ref }));
  expect(dataAt(messages, componentDataPath(TABLE, 'rows'))).toMatchObject({ updateDataModel: { surfaceId: turnId, value: rows } });
  const values = Object.fromEntries((fresh.totals.rows[0]?.measures ?? []).map((item) => [measureKey(item.fn, item.column), item.value]));
  expect(dataAt(messages, componentDataPath(CARD, 'values'))).toMatchObject({ updateDataModel: { surfaceId: turnId, value: values } });

  expect(await expensesOf(description)).toHaveLength(1);
  const traceId = logged(logs, 'action')?.['traceId'];
  expect(await changesOf(description)).toEqual([{ kind: 'created', traceId }]);
  expect(await eventsOf(turnId)).toEqual([{ componentId: FORM, kind: 'submitted', actionName: ACTION, payload: context, traceId }]);
});

// What the Form's own check of a column says of a value (fieldSchema, the check the browser runs): the server refuses
// with the same descriptor, so the user reads one message whichever side caught it (#239)
function refusalOf(column: ColumnMetadata | undefined, value: unknown): MessageDescriptor | undefined {
  if (column === undefined) {return undefined;}
  const [issue] = fieldSchema(column).safeParse(value).error?.issues ?? [];
  return issue === undefined ? undefined : fieldRefusal(issue);
}

test.each<[string, Record<string, unknown>, string, MessageDescriptor | undefined]>([
  ['a negative amount', { amount: '-1.00' }, 'amount', refusalOf(COLUMNS.find((column) => column.key === 'amount'), '-1.00')],
  ['a missing date', { spentOn: undefined }, 'spentOn', { id: fieldMessageKeys.Contracts.Data.Fields.Required }],
  // The action's rule, which no column constraint can state: a date after today in the owner's time zone
  ['a date after today', { spentOn: '2999-01-01' }, 'spentOn', { id: ruleMessageKeys.Contracts.Data.Rules.MaxDate.AfterToday }],
])('%s saves nothing, records no event, and names the field with its message; the log names fields only', async (_label, change, field, refusal) => {
  const { turnId } = await seedTurn(LOCAL_USER_ID);
  const description = `Refused ${hex(4)}`;
  const logs = captureLogLines();
  const context = Object.fromEntries(Object.entries({ ...valid(description), ...change }).filter(([, value]) => value !== undefined));
  const reply = await withActions({ tools: anyTools(), logs }, (url) => postAction(url, turnId, context));

  expect(refusal).toBeDefined();
  expect(reply).toEqual({ status: 400, json: { error: 'invalid_input', fieldErrors: { [field]: refusal } } });
  expect(await expensesOf(description)).toEqual([]);
  expect(await changesOf(description)).toEqual([]);
  expect(await eventsOf(turnId)).toEqual([]);
  expect(logged(logs, 'action refused')).toMatchObject({ fields: [field] });
  expect(logs.text()).not.toContain(description);
});

test('a body that does not fit the request is refused as invalid_input naming no field, and saves nothing', async () => {
  const { turnId } = await seedTurn(LOCAL_USER_ID);
  // An action with no kind, component, time or context: the client's defect, not a value a user entered
  const reply = await withActions({ tools: anyTools() }, async (url) => {
    const sent = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: { name: ACTION, surfaceId: turnId } }) });
    return { status: sent.status, json: z.unknown().parse(await sent.json()) };
  });

  expect(reply).toEqual({ status: 400, json: { error: 'invalid_input' } });
  expect(await eventsOf(turnId)).toEqual([]);
});

test('only a published action runs: an unknown one and the system-create turn event are refused', async () => {
  const { turnId } = await seedTurn(LOCAL_USER_ID);
  const description = `Unpublished ${hex(4)}`;
  await withActions({ tools: anyTools() }, async (url) => {
    for (const name of ['deleteExpense', RECORD_TURN_EVENT]) {expect((await postAction(url, turnId, valid(description), { name })).status).toBe(400);}
  });
  expect(await expensesOf(description)).toEqual([]);
  expect(await eventsOf(turnId)).toEqual([]);
});

test("another user's turn, a deleted or unknown turn, and a component that is not the action's Form are refused", async () => {
  const theirs = await seedTurn(chat.otherUser);
  const mine = await seedTurn(LOCAL_USER_ID);
  const deleted = await seedTurn(LOCAL_USER_ID);
  await withDataContext(chat.chatApp, { userId: LOCAL_USER_ID, ...APP, traceId: hex(16) }, (tx) => softDeleteConversation(tx, deleted.conversationId));
  const description = `Scoped ${hex(4)}`;
  await withActions({ tools: anyTools() }, async (url) => {
    for (const turnId of [theirs.turnId, deleted.turnId, randomUUID()]) {expect((await postAction(url, turnId, valid(description))).status).toBe(404);}
    for (const sourceComponentId of [TABLE, 'c9']) {expect((await postAction(url, mine.turnId, valid(description), { sourceComponentId })).status).toBe(400);}
  });
  expect(await expensesOf(description)).toEqual([]);
  expect(await eventsOf(mine.turnId)).toEqual([]);
});

test('a failure before commit rolls the expense, its change row and the event back, and logs only the trace, code and constraint', async () => {
  const { turnId } = await seedTurn(LOCAL_USER_ID);
  const description = `Rolled back ${hex(4)}`;
  // The same login, but its transaction fails after the unit wrote the expense and the event, before COMMIT
  const failing: Database = {
    ...chat.orchestrator,
    transaction: (work) =>
      chat.orchestrator.transaction(async (tx) => {
        const result = await work(tx);
        await tx.execute(sql`SELECT 1 / 0`);
        return result;
      }),
  };
  const logs = captureLogLines();
  const reply = await withActions({ tools: anyTools(), orchestrator: failing, logs }, (url) => postAction(url, turnId, valid(description)));

  expect(reply.status).toBe(500);
  expect(reply.json).toEqual({ error: 'internal' });
  expect(await expensesOf(description)).toEqual([]);
  expect(await changesOf(description)).toEqual([]);
  expect(await eventsOf(turnId)).toEqual([]);
  // 22012 is PostgreSQL's division_by_zero
  expect(logged(logs, 'action failed')).toMatchObject({ traceId: expect.any(String), errorCode: '22012', constraintName: null });
  expect(logs.text()).not.toContain(description);
});

test('two submits of one Form at once save one expense: one is 200, the other 409, and its expense rolls back', async () => {
  const { turnId } = await seedTurn(LOCAL_USER_ID);
  const description = `Twice ${hex(4)}`;
  const statuses = await withActions({ tools: anyTools() }, (url) =>
    Promise.all([postAction(url, turnId, valid(description)), postAction(url, turnId, valid(description))]),
  );

  expect(statuses.map((reply) => reply.status).sort()).toEqual([200, 409]);
  expect(statuses.find((reply) => reply.status === 409)?.json).toEqual({ error: 'conflict' });
  expect(await expensesOf(description)).toHaveLength(1);
  expect(await eventsOf(turnId)).toHaveLength(1);
});

test('a cancel records the event and returns the cancelled state; a second cancel or a later submit is 409 and saves nothing', async () => {
  const { turnId } = await seedTurn(LOCAL_USER_ID);
  const description = `Cancelled ${hex(4)}`;
  await withActions({ tools: anyTools() }, async (url) => {
    const cancelled = await postAction(url, turnId, {}, { kind: 'cancel' });
    expect(cancelled.status).toBe(200);
    const { messages } = postActionResponse.parse(cancelled.json);
    expect(messages).toEqual([stateOf(messages)]);
    expect(stateOf(messages)).toMatchObject({ updateDataModel: { value: { status: 'cancelled' } } });

    expect(await postAction(url, turnId, {}, { kind: 'cancel' })).toEqual({ status: 409, json: { error: 'conflict' } });
    expect(await postAction(url, turnId, valid(description))).toEqual({ status: 409, json: { error: 'conflict' } });
  });
  expect(await expensesOf(description)).toEqual([]);
  expect(await eventsOf(turnId)).toMatchObject([{ componentId: FORM, kind: 'cancelled', payload: null }]);
});

test('a replay that fails after the commit still answers 200 with the submitted state alone, and logs the failure', async () => {
  const { turnId } = await seedTurn(LOCAL_USER_ID);
  const description = `Saved ${hex(4)}`;
  const broken: DataTools = {
    list: async () => [],
    call: async () => {
      throw new Error('the data service is down');
    },
    close: async () => undefined,
  };
  const logs = captureLogLines();
  const reply = await withActions({ tools: broken, logs }, (url) => postAction(url, turnId, valid(description)));

  expect(reply.status).toBe(200);
  const { messages } = postActionResponse.parse(reply.json);
  expect(messages).toEqual([stateOf(messages)]);
  expect(stateOf(messages)).toMatchObject({ updateDataModel: { value: { status: 'submitted' } } });
  expect(await expensesOf(description)).toHaveLength(1);
  expect(logged(logs, 'action replay failed')).toMatchObject({ traceId: expect.any(String) });
});
