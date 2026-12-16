import { createHash, randomUUID } from 'node:crypto';
import { ConversationNotFoundError, conversationTitle, getConversation, modelCallsToday, recordTurn, type TurnBundle } from 'platform-shared-chat-data';
import { failureFields, withDataContext } from 'platform-shared-iam-data';
import type { Logger } from 'platform-shared-logging';
import type { Database, Queryable } from 'platform-shared-postgres';
import type { ServiceProvider } from 'platform-shared-service-providers';
import {
  answerEvent,
  errorEvent,
  postTurnRequest,
  storableText,
  storableValue,
  todayIn,
  type ConversationSummary,
  type TurnView,
} from 'runtime-agnostic-chat-contracts';
import { buildSurface, type SurfaceOptions } from '../a2ui/build-surface.ts';
import { historySurface } from '../a2ui/history-surface.ts';
import type { DataTools } from '../agent/data-tools.ts';
import { runTurn, type TurnOutcome } from '../agent/run-turn.ts';
import { readJson, sendJson } from './body.ts';
import { latestIso } from './latest-iso.ts';
import type { Route } from './router.ts';
import { startEventStream, startHeartbeat, writeEvent } from './sse.ts';
import { traceparentOf } from './trace-ids.ts';

/** This service's row in `iam.apps`. */
export const APP_ID = 'platform-chat-app';

export interface TurnsRouteOptions {
  /** The `chat_wrtr_lgn` pool, created on first use. */
  readonly database: () => Promise<Database>;
  /** The selected service provider; its client is created on first use. */
  readonly serviceProvider: ServiceProvider;
  /**
   * The data tools for one turn, signed for its caller's user and role and its trace; `signal` ends its setup at the
   * turn's deadline or when the client leaves.
   */
  readonly dataTools: (signing: DataSigning, signal: AbortSignal) => Promise<DataTools>;
  readonly appVersion: string;
  readonly promptMaxLength: number;
  readonly agentMaxSteps: number;
  readonly modelTimeoutMs: number;
  /**
   * The most model calls one user's turns may make in a local day (`MODEL_CALLS_PER_DAY`, ADR 0093): a live setting,
   * read on each turn, so a new value takes effect without a deploy.
   */
  readonly modelCallsPerDay: () => Promise<number>;
  /** The currency, the owner's time zone, and the handed-in datasets and actions every surface is built from. */
  readonly surface: SurfaceOptions;
  readonly logger: Logger;
  readonly heartbeatMs?: number;
  /** The time a turn starts at: its local day for the daily cap and the model's "today"; tests fix the day. */
  readonly clock?: () => Date;
}

/** What each data service call is signed with: only the server-resolved caller's user and role, and the trace (FR-011). */
export interface DataSigning {
  readonly userId: string;
  readonly role: string;
  readonly traceparent: string;
}

const fingerprint = (rows: unknown): string => createHash('sha256').update(JSON.stringify(rows)).digest('hex');

type BundleInput = {
  readonly outcome: TurnOutcome;
  readonly turnId: string;
  readonly conversationId: string;
  readonly isNew: boolean;
  readonly prompt: string;
  readonly ids: { readonly traceId: string; readonly spanId: string };
  readonly surface: SurfaceOptions;
};

/**
 * Everything the turn writes (data-model.md persistence protocol); results only those the plan shows. The stored
 * answer holds no live component, which only the live answer sends (FR-027, ADR 0069).
 */
export function bundleOf({ outcome, turnId, conversationId, isNew, prompt, ids, surface }: BundleInput): TurnBundle {
  const answered = outcome.status === 'answered' && outcome.plan?.outcome === 'answered' ? outcome.plan : undefined;
  const shown = new Set(answered?.components.flatMap((component) => (component.resultId === undefined ? [] : [component.resultId])) ?? []);
  // A conversation is titled by its first answered plan, else by its prompt (FR-007)
  const conversation: TurnBundle['conversation'] = isNew
    ? answered === undefined
      ? { id: conversationId, title: conversationTitle(prompt), titleSource: 'prompt' }
      : { id: conversationId, title: answered.title, titleSource: 'agent' }
    : undefined;
  return {
    ...(conversation !== undefined && { conversation }),
    turn: {
      id: turnId,
      conversationId,
      prompt,
      status: outcome.status,
      reason: outcome.reason,
      sectionTitle: answered?.sectionTitle ?? null,
      presentationPlan: answered ?? null,
      messages: historySurface(outcome.messages, answered, [], turnId, surface),
      traceId: ids.traceId,
    },
    agentSteps: outcome.steps.map((step) => ({ ...step, turnId, ...ids })),
    toolCalls: outcome.toolCalls.map((call) => ({ ...call, turnId, ...ids })),
    turnResults: [...outcome.results.values()]
      .filter((result) => shown.has(result.resultId))
      .map((result) => ({ id: randomUUID(), turnId, resultId: result.resultId, toolResult: result, fingerprint: fingerprint(result.rows), asOf: result.asOf, ...ids })),
  };
}

/** A turn's outcome when its own rows were refused: failed, holding nothing the model wrote. */
const NOT_STORED: TurnOutcome = { status: 'failed', reason: 'not_stored', plan: undefined, messages: [], results: new Map(), steps: [], toolCalls: [] };

type StepRow = TurnBundle['agentSteps'][number];
const storableStep = (step: StepRow): StepRow => ({
  ...step,
  messagesSent: storableValue(step.messagesSent),
  rawReply: step.rawReply === null ? null : storableText(step.rawReply),
  toolCallsRequested: storableValue(step.toolCallsRequested),
  validationErrors: storableValue(step.validationErrors),
});

/**
 * What a turn writes when its own rows were refused (text the database cannot store, a value a check rejects): the
 * turn as failed, `not_stored`, with every model call it made, their text made storable, so the daily cap still
 * counts them (ADR 0093). Its plan, tool calls and results are left out, since any of them may be what was refused;
 * a new conversation takes the prompt's title.
 */
export function notStoredBundle(refused: TurnBundle, input: Omit<BundleInput, 'outcome'>): TurnBundle {
  return { ...bundleOf({ ...input, outcome: NOT_STORED }), agentSteps: refused.agentSteps.map(storableStep) };
}

// The turn's own ids, so rows the database writes from the context (a conversation's change row) carry the same trace
// as the rows the turn writes itself, with tracing off too
async function inContext<T>(
  options: TurnsRouteOptions,
  userId: string,
  ids: { readonly traceId: string; readonly spanId: string },
  work: (tx: Queryable) => Promise<T>,
): Promise<T> {
  return withDataContext(await options.database(), { userId, appId: APP_ID, appVersion: options.appVersion, ...ids }, work);
}

/**
 * `POST /turns` (spec 012 contracts/http-api.md): a refused prompt or unknown conversation is answered before the
 * stream starts; then progress events, `: ping` heartbeats, and the turn's one `answer` or `error` event, sent only
 * after the turn and all its rows are committed in one transaction (data-model.md persistence protocol).
 */
export function turnsRoute(options: TurnsRouteOptions): Route {
  const { promptMaxLength, agentMaxSteps, modelTimeoutMs, surface, logger, heartbeatMs, clock = () => new Date() } = options;
  return {
    method: 'POST',
    path: '/turns',
    handler: async (request, response, { caller, ids }) => {
      const body = await readJson(request, postTurnRequest);
      if (!body.ok) {
        // A blank prompt, or one the database cannot store, is the schema's prompt issue; anything else is malformed input
        const promptIssue = body.status === 400 && body.fields.includes('prompt');
        sendJson(response, body.status, promptIssue ? { error: 'invalid_prompt' } : body.body);
        return;
      }
      const { prompt, conversationId } = body.value;
      if (prompt.length > promptMaxLength) {
        // The length only: the prompt may hold personal data (FR-019)
        logger.info('prompt refused', { promptLength: prompt.length, traceId: ids.traceId });
        sendJson(response, 400, { error: 'invalid_prompt' });
        return;
      }
      // The daily model-call cap: counted from the user's stored model calls, so every Lambda copy agrees; checked once
      // before the turn, so a turn begun under the cap may pass it by at most its own calls (ADR 0093)
      const limit = await options.modelCallsPerDay();
      const now = clock();
      const modelCalls = await inContext(options, caller.userId, ids, (tx) => modelCallsToday(tx, { now, timeZone: surface.timeZone }));
      if (modelCalls >= limit) {
        logger.info('turn refused', { reason: 'daily_limit_reached', userId: caller.userId, modelCalls, limit, traceId: ids.traceId });
        sendJson(response, 429, { error: 'daily_limit_reached' });
        return;
      }
      if (conversationId !== undefined) {
        try {
          await inContext(options, caller.userId, ids, (tx) => getConversation(tx, conversationId));
        } catch (error) {
          if (!(error instanceof ConversationNotFoundError)) throw error;
          sendJson(response, 404, { error: 'not_found' });
          return;
        }
      }

      startEventStream(response);
      const clientGone = new AbortController();
      response.on('close', () => {
        if (!response.writableEnded) clientGone.abort();
      });
      const signal = AbortSignal.any([clientGone.signal, AbortSignal.timeout(modelTimeoutMs)]);
      const stopHeartbeat = startHeartbeat(response, heartbeatMs);
      const turnId = randomUUID();
      const traceparent = traceparentOf(ids);
      let outcome: TurnOutcome;
      let tools: DataTools | undefined;
      try {
        tools = await options.dataTools({ userId: caller.userId, role: caller.role, traceparent }, signal);
        outcome = await runTurn({
          serviceProvider: options.serviceProvider,
          tools,
          prompt,
          today: todayIn(surface.timeZone, now),
          timeZone: surface.timeZone,
          actions: surface.actions,
          messages: surface.messages,
          maxSteps: agentMaxSteps,
          signal,
          stopped: () => (clientGone.signal.aborted ? 'aborted' : 'timed_out'),
          onProgress: (phase) => writeEvent(response, 'progress', { phase }),
          view: (plan, results) => buildSurface(turnId, plan, results, surface),
        });
      } catch (error) {
        // Reaching the data service failed before the loop could record anything of its own
        const status = signal.aborted ? (clientGone.signal.aborted ? 'aborted' : 'timed_out') : 'failed';
        if (status === 'failed') logger.warn('turn data unavailable', { traceId: ids.traceId, ...failureFields(error) });
        outcome = { status, reason: status === 'failed' ? 'data_unavailable' : null, plan: undefined, messages: [], results: new Map(), steps: [], toolCalls: [] };
      } finally {
        stopHeartbeat();
        await tools?.close().catch(() => undefined);
      }

      const isNew = conversationId === undefined;
      const conversation = conversationId ?? randomUUID();
      const input = { turnId, conversationId: conversation, isNew, prompt, ids, surface };
      const store = async (ended: TurnOutcome, rows: TurnBundle) => ({
        ended,
        rows,
        // The turn is written even when the client left: an aborted turn is still recorded (spec.md Edge Cases)
        saved: await inContext(options, caller.userId, ids, async (tx) => {
          await recordTurn(tx, rows);
          return getConversation(tx, conversation);
        }),
      });
      const bundle = bundleOf({ outcome, ...input });
      // A refused row must not take the turn's model calls with it: the daily cap counts them (ADR 0093)
      const { ended, rows, saved } = await store(outcome, bundle).catch((error: unknown) => {
        logger.warn('turn not stored', { traceId: ids.traceId, steps: bundle.agentSteps.length, ...failureFields(error) });
        return store(NOT_STORED, notStoredBundle(bundle, input));
      });
      logger.info('turn', { status: ended.status, steps: rows.agentSteps.length, toolCalls: rows.toolCalls.length, traceId: ids.traceId });
      if (clientGone.signal.aborted) return;

      const row = saved.turns.find((turn) => turn.id === turnId);
      const summary: ConversationSummary = saved.conversation;
      const turn: TurnView = {
        id: turnId,
        prompt,
        status: ended.status,
        messages: ended.messages,
        asOf: latestIso(rows.turnResults.map((result) => result.asOf)),
        stale: false,
        createdAt: row?.createdAt ?? new Date().toISOString(),
      };
      if (turn.status === 'answered') writeEvent(response, 'answer', answerEvent.parse({ conversation: summary, turn }));
      else writeEvent(response, 'error', errorEvent.parse({ conversation: summary, turn }));
      response.end();
    },
  };
}
