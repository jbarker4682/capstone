import { randomBytes, randomUUID } from 'node:crypto';
import { CHAT_WRITER, recordTurn } from 'platform-shared-chat-data';
import { FIN_WRITER, finDatasets } from 'platform-shared-fin-data';
import { LOCAL_USER_ID, QueryRefusedError, SYSTEM_AUDIT_USER_ID, withDataContext, withUnitOfWork } from 'platform-shared-iam-data';
import { sql, type SqlStatement } from 'platform-shared-postgres';
import { chatTenant, type ChatTenant } from './chat-server.ts';

// T043 and T046 (#222, #231, ADR 0070): the unit of work on the real chat and fin orchestrator, which POST /actions
// runs a Form's submit on. The login's refusals and the rollback are proven with fixture domains in
// platform-shared-iam-data.

let chat: ChatTenant;

beforeAll(async () => {
  chat = await chatTenant();
});

afterAll(() => chat.close());

const traceId = (): string => randomBytes(16).toString('hex');
const spanId = (): string => randomBytes(8).toString('hex');
const category = (finDatasets['expenses']?.columns ?? []).find((column) => column.key === 'categoryId')?.values?.[0] ?? '';

/** Rows as the audit app reads them: every row and change row, whoever owns it. */
function audited(statement: SqlStatement): Promise<unknown[]> {
  const audit = { userId: SYSTEM_AUDIT_USER_ID, appId: 'platform-audit-app', appVersion: '0.1.0', traceId: traceId() };
  return withDataContext(chat.auditor, audit, (tx) => tx.query(statement, (row) => row));
}

it('writes addExpense through the orchestrator as the fin writer group, on the expense and its change row', async () => {
  const context = { userId: LOCAL_USER_ID, appId: 'platform-chat-app', appVersion: '0.0.1', traceId: traceId() };
  const values = { spentOn: '2026-11-01', description: 'Orchestrated lunch', categoryId: category, amount: '12.50' };

  const [row] = await withUnitOfWork(chat.orchestrator, context, [{ action: 'addExpense', values }]);

  expect(row).toBeDefined();
  expect(await audited(sql`SELECT created_by_db_role AS role FROM fin.expenses WHERE description = ${values.description}`)).toEqual([
    { role: FIN_WRITER },
  ]);
  expect(await audited(sql`SELECT kind, created_by_db_role AS role FROM fin.expense_changes WHERE trace_id = ${context.traceId}`)).toEqual([
    { kind: 'created', role: FIN_WRITER },
  ]);
});

// With the span id POST /actions passes (api/actions.ts), which a turn event's row requires
const context = () => ({ userId: LOCAL_USER_ID, appId: 'platform-chat-app', appVersion: '0.0.1', traceId: traceId(), spanId: spanId(), timeZone: 'America/New_York' });

/** An answered turn of the local developer whose plan is one Form, stored as no messages, as POST /turns stores it. */
async function formTurn(): Promise<string> {
  const turnId = randomUUID();
  const conversationId = randomUUID();
  const plan = { outcome: 'answered', title: 'Add an expense', components: [{ component: 'Form', action: 'addExpense' }] };
  const turn = { id: turnId, conversationId, prompt: 'Add an expense', status: 'answered', reason: null, sectionTitle: null, presentationPlan: plan, messages: [], traceId: traceId() };
  await withDataContext(chat.chatApp, context(), (tx) =>
    recordTurn(tx, { conversation: { id: conversationId, title: plan.title, titleSource: 'agent' }, turn, agentSteps: [], toolCalls: [], turnResults: [] }),
  );
  return turnId;
}

const event = (turnId: string, kind: 'submitted' | 'cancelled', payload: unknown) => ({
  action: 'recordTurnEvent',
  values: { turnId, componentId: 'c1', kind, actionName: 'addExpense', payload },
});

it('writes addExpense and its turn event in one unit, each as its own writer group, under one trace (T043)', async () => {
  const turnId = await formTurn();
  const request = context();
  const values = { spentOn: '2026-11-01', description: `Submitted ${traceId()}`, categoryId: category, amount: '12.50' };

  await withUnitOfWork(chat.orchestrator, request, [{ action: 'addExpense', values }, event(turnId, 'submitted', values)]);

  // An expense keeps its trace on its change row; a turn event carries its own
  expect(await audited(sql`SELECT kind, created_by_db_role AS role FROM fin.expense_changes WHERE trace_id = ${request.traceId}`)).toEqual([
    { kind: 'created', role: FIN_WRITER },
  ]);
  expect(await audited(sql`SELECT kind, created_by_db_role AS role, trace_id AS "traceId" FROM chat.turn_events WHERE turn_id = ${turnId}::uuid`)).toEqual([
    { kind: 'submitted', role: CHAT_WRITER, traceId: request.traceId },
  ]);
});

it("records a cancel through the chat writer's own login, as the chat writer group", async () => {
  const turnId = await formTurn();
  await withUnitOfWork(chat.chatApp, context(), [event(turnId, 'cancelled', null)]);
  expect(await audited(sql`SELECT kind, created_by_db_role AS role FROM chat.turn_events WHERE turn_id = ${turnId}::uuid`)).toEqual([
    { kind: 'cancelled', role: CHAT_WRITER },
  ]);
});

it('refuses an expense dated after today in the request time zone before connecting', () => {
  const values = { spentOn: '2999-01-01', description: 'Later lunch', categoryId: category, amount: '12.50' };
  // Thrown before withUnitOfWork returns its promise, so no transaction was opened
  const attempt = () => withUnitOfWork(chat.orchestrator, context(), [{ action: 'addExpense', values }]);
  expect(attempt).toThrow(QueryRefusedError);
  expect(attempt).toThrow('spentOn must not be after today');
});
