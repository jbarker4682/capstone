import { randomUUID } from 'node:crypto';
import {
  ServiceProviderTimeoutError,
  ServiceProviderUnavailableError,
  type AgentInvocationRequest,
  type ClientMessage,
  type ClientResponse,
  type ServiceProvider,
} from 'platform-shared-service-providers';
import {
  checkPlanAccepts,
  PRESENTATION_PLAN_FORMAT,
  presentationPlan,
  type A2UIServerMessage,
  type PresentationPlan,
  type ProgressEvent,
  type TurnStatus,
} from 'runtime-agnostic-chat-contracts';
import { formatDefault, type ActionMetadata, type Messages, type ToolResult } from 'runtime-agnostic-shared-data-contracts';
import type { PublishedActions } from '../published-actions.ts';
import type { DataTools, ToolOutcome } from './data-tools.ts';
import { dateMessage, PLAN_PROMPT, TOOLS_PROMPT } from './prompts.ts';

/** One model attempt, as `chat.agent_steps` stores it (data-model.md); the turn id is added when the turn is written. */
export interface StepRecord {
  readonly id: string;
  readonly stepNumber: number;
  readonly provider: ServiceProvider['id'];
  readonly model: string;
  readonly messagesSent: ClientMessage[];
  readonly rawReply: string | null;
  readonly toolCallsRequested: readonly AgentInvocationRequest[] | null;
  readonly validationOutcome: 'valid' | 'invalid' | 'error' | 'timeout' | null;
  readonly validationErrors: string[] | null;
  readonly durationMs: number;
}

/** One tool call, as `chat.tool_calls` stores it. */
export interface ToolCallRecord {
  readonly id: string;
  readonly agentStepId: string;
  readonly toolName: string;
  readonly arguments: unknown;
  readonly outcome: ToolOutcome['outcome'];
  readonly resultId: string | null;
  readonly errorCode: string | null;
  readonly durationMs: number;
}

export type ViewResult = { readonly ok: true; readonly messages: A2UIServerMessage[] } | { readonly ok: false; readonly issues: string[] };

export interface TurnInput {
  readonly serviceProvider: ServiceProvider;
  readonly tools: DataTools;
  readonly prompt: string;
  /** The day the turn runs (`YYYY-MM-DD`) in `timeZone`, the owner's, so the model can turn "the past week" into dates. */
  readonly today: string;
  readonly timeZone: string;
  /** The actions a plan's components may name: the ones the datasets publish (ADR 0069), by name. */
  readonly actions: PublishedActions;
  /** The `en-US` text the domains register for their columns' message keys, which name an action's fields (#328). */
  readonly messages: Messages;
  readonly maxSteps: number;
  /** Aborts every model and tool call: the turn's deadline or the client leaving. */
  readonly signal: AbortSignal;
  /** Which terminal status an abort means; the caller knows which of its signals fired. */
  readonly stopped: () => 'timed_out' | 'aborted';
  readonly onProgress: (phase: ProgressEvent['phase']) => void;
  /** Builds an answered plan's messages; its issues count as an invalid plan, so they get the retry too. */
  readonly view: (plan: Extract<PresentationPlan, { outcome: 'answered' }>, results: ReadonlyMap<string, ToolResult>) => ViewResult;
  /** Milliseconds for durations; tests pass a fake clock. */
  readonly now?: () => number;
}

export interface TurnOutcome {
  readonly status: TurnStatus;
  /** Why a turn that isn't answered ended; a refusal's reason, or a fixed code. Never data. */
  readonly reason: string | null;
  readonly plan: PresentationPlan | undefined;
  readonly messages: A2UIServerMessage[];
  /** The results the tools returned, by result id: the turn's snapshots. */
  readonly results: ReadonlyMap<string, ToolResult>;
  readonly steps: readonly StepRecord[];
  readonly toolCalls: readonly ToolCallRecord[];
}

/** One more try after an invalid plan, then the turn fails (FR-014). Exported for the eval set's step bounds. */
export const PLAN_ATTEMPTS = 2;

// A result that matched nothing: no rows, or a summary whose every measure is null (sum, avg, min and max over zero
// rows; count gives 0, a real answer). An ungrouped summary is one row even over nothing, so its totalRows can't say;
// a summary query may name no measures, and one with none is judged by its rows alone (#326)
function isEmptyResult(result: ToolResult): boolean {
  if (result.totalRows === 0) return true;
  if (result.kind === 'rows' || result.query.measures.length === 0) return false;
  return result.rows.length > 0 && result.rows.every((row) => row.measures.every((measure) => measure.value === null));
}

// What Phase 2 needs to know about each result: enough to bind it, not its rows; `empty` says only that nothing
// matched, as totalRows 0 does for rows
function resultList(results: ReadonlyMap<string, ToolResult>): string {
  const list = [...results.values()].map((result) => ({
    resultId: result.resultId,
    kind: result.kind,
    dataset: result.query.dataset,
    grouped: result.kind === 'summary' && (result.query.groupBy?.length ?? 0) > 0,
    columns: result.columns.map((column) => column.key),
    totalRows: result.totalRows,
    empty: isEmptyResult(result),
  }));
  return `The results of this turn: ${JSON.stringify(list)}`;
}

// What Phase 2 needs to know about each action: its name and the fields it asks for, as the user sees them, in the
// English the domains register for each field's message key
function actionList(actions: PublishedActions, messages: Messages): string {
  const list = [...actions.values()].map(({ action, columns }) => ({
    name: action.name,
    kind: action.kind,
    fields: columns.map((column) => formatDefault({ id: column.messageKey }, messages)),
  }));
  return `The actions the user can take: ${JSON.stringify(list)}`;
}

function parsePlan(raw: string, results: ReadonlyMap<string, ToolResult>, actions: ReadonlyMap<string, ActionMetadata>): { plan: PresentationPlan } | { issues: string[] } {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return { issues: ['the reply is not JSON'] };
  }
  const parsed = presentationPlan.safeParse(json);
  if (!parsed.success) return { issues: parsed.error.issues.map((issue) => `${issue.path.map(String).join('.') || 'plan'}: ${issue.message}`) };
  const accepts = checkPlanAccepts(parsed.data, { results, actions });
  return accepts.length === 0 ? { plan: parsed.data } : { issues: accepts };
}

/**
 * One turn of the two-phase agent loop (spec 012 FR-012, ADR 0041). Phase 1 offers the read-only tools, with no
 * output format, until the model stops calling them or `maxSteps` model calls were made. Phase 2 offers no tools and
 * asks for a presentation plan in the plan's JSON Schema, retried once when invalid. Every attempt and tool call is
 * recorded for the turn's audit rows, whatever the outcome.
 */
export async function runTurn(input: TurnInput): Promise<TurnOutcome> {
  const { serviceProvider, tools, prompt, today, timeZone, actions, maxSteps, signal, stopped, onProgress, view, now = () => performance.now() } = input;
  const actionMetadata = new Map([...actions].map(([name, published]): [string, ActionMetadata] => [name, published.action]));
  const steps: StepRecord[] = [];
  const toolCalls: ToolCallRecord[] = [];
  const results = new Map<string, ToolResult>();
  const end = (status: TurnStatus, reason: string | null, plan?: PresentationPlan, messages: A2UIServerMessage[] = []): TurnOutcome => ({
    status,
    reason,
    plan,
    messages,
    results,
    steps,
    toolCalls,
  });
  // Any failure while the signal is aborted is the abort, whatever error the call raised
  const failed = (error: unknown): TurnOutcome => {
    if (signal.aborted) return end(stopped(), null);
    if (error instanceof ServiceProviderTimeoutError) return end('timed_out', null);
    return end('failed', error instanceof ServiceProviderUnavailableError ? 'model_unavailable' : 'model_error');
  };
  const ask = async (messagesSent: ClientMessage[], options: { tools?: Awaited<ReturnType<DataTools['list']>>; format?: Record<string, unknown> }) => {
    const id = randomUUID();
    const started = now();
    const record = (reply: ClientResponse | undefined, validation: Pick<StepRecord, 'validationOutcome' | 'validationErrors'>) => {
      steps.push({
        id,
        stepNumber: steps.length + 1,
        provider: serviceProvider.id,
        model: serviceProvider.client.providerModelKey,
        messagesSent,
        rawReply: reply?.content ?? null,
        toolCallsRequested: reply === undefined || reply.toolCalls.length === 0 ? null : reply.toolCalls,
        durationMs: Math.max(0, Math.round(now() - started)),
        ...validation,
      });
      return id;
    };
    try {
      const reply = await serviceProvider.client.chat({ messages: messagesSent, ...options, signal });
      return { reply, record: (validation: Pick<StepRecord, 'validationOutcome' | 'validationErrors'>) => record(reply, validation) };
    } catch (error) {
      const timedOut = signal.aborted || error instanceof ServiceProviderTimeoutError;
      record(undefined, { validationOutcome: timedOut ? 'timeout' : 'error', validationErrors: null });
      throw error;
    }
  };

  // Phase 1: tools, no format
  const messages: ClientMessage[] = [
    { role: 'system', content: TOOLS_PROMPT },
    { role: 'system', content: dateMessage(today, timeZone) },
    { role: 'user', content: prompt },
  ];
  let definitions: Awaited<ReturnType<DataTools['list']>>;
  try {
    definitions = await tools.list(signal);
  } catch {
    return signal.aborted ? end(stopped(), null) : end('failed', 'data_unavailable');
  }
  const offered = new Set(definitions.map((tool) => tool.name));
  let stillCalling = false;
  // A tool call that answered gave the turn context to plan from, even one that produced no result, such as the dataset
  // list a component showing an action needs (#227)
  let answered = false;
  for (let step = 1; step <= maxSteps; step += 1) {
    onProgress('thinking');
    let asked: Awaited<ReturnType<typeof ask>>;
    try {
      asked = await ask([...messages], { tools: definitions });
    } catch (error) {
      return failed(error);
    }
    const stepId = asked.record({ validationOutcome: null, validationErrors: null });
    const calls = asked.reply.toolCalls;
    stillCalling = calls.length > 0;
    if (!stillCalling) break;
    messages.push({ role: 'assistant', content: asked.reply.content, toolCalls: calls });
    onProgress('querying_data');
    for (const call of calls) {
      const started = now();
      let outcome: ToolOutcome;
      if (!offered.has(call.name)) outcome = { outcome: 'refused', content: `there is no tool named ${call.name}` };
      else {
        try {
          outcome = await tools.call(call.name, call.arguments, signal);
        } catch {
          if (signal.aborted) return end(stopped(), null);
          outcome = { outcome: 'error', content: 'the tool call failed' };
        }
      }
      const result = outcome.outcome === 'ok' ? outcome.result : undefined;
      if (result !== undefined) results.set(result.resultId, result);
      if (outcome.outcome === 'ok') answered = true;
      toolCalls.push({
        id: randomUUID(),
        agentStepId: stepId,
        toolName: call.name,
        arguments: call.arguments,
        outcome: outcome.outcome,
        resultId: result?.resultId ?? null,
        errorCode: outcome.outcome === 'ok' ? null : outcome.outcome,
        durationMs: Math.max(0, Math.round(now() - started)),
      });
      messages.push({ role: 'tool', toolCallId: call.id, toolName: call.name, content: outcome.content });
    }
  }
  // Out of steps with nothing found: no plan could bind a result (spec.md Edge Cases, AGENT_MAX_STEPS)
  if (stillCalling && results.size === 0 && !answered) return end('failed', 'no_data');

  // Phase 2: format, no tools
  onProgress('validating_view');
  const base: ClientMessage[] = [
    { role: 'system', content: PLAN_PROMPT },
    { role: 'user', content: prompt },
    { role: 'user', content: resultList(results) },
    { role: 'user', content: actionList(actions, input.messages) },
  ];
  let retry: ClientMessage[] = [];
  for (let attempt = 1; attempt <= PLAN_ATTEMPTS; attempt += 1) {
    let asked: Awaited<ReturnType<typeof ask>>;
    try {
      asked = await ask([...base, ...retry], { format: PRESENTATION_PLAN_FORMAT });
    } catch (error) {
      return failed(error);
    }
    const checked = parsePlan(asked.reply.content, results, actionMetadata);
    const built = 'plan' in checked && checked.plan.outcome === 'answered' ? view(checked.plan, results) : undefined;
    const issues = 'issues' in checked ? checked.issues : built !== undefined && !built.ok ? built.issues : [];
    asked.record({ validationOutcome: issues.length === 0 ? 'valid' : 'invalid', validationErrors: issues.length === 0 ? null : issues });
    if ('plan' in checked && issues.length === 0) {
      if (checked.plan.outcome === 'refused') return end('refused', checked.plan.refusalReason, checked.plan);
      return end('answered', null, checked.plan, built?.ok === true ? built.messages : []);
    }
    retry = [
      { role: 'assistant', content: asked.reply.content },
      { role: 'user', content: `That plan is invalid: ${issues.join('; ')}. Reply again with a corrected plan.` },
    ];
  }
  return end('failed', 'invalid_plan');
}
