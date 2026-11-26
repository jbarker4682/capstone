import { createHash, randomUUID } from 'node:crypto';
import type { Ai } from 'platform-shared-ai';
import { ConversationNotFoundError, conversationTitle, getConversation, recordTurn, type TurnBundle } from 'platform-shared-chat-data';
import { failureFields, withDataContext } from 'platform-shared-iam-data';
import type { Logger } from 'platform-shared-logging';
import type { Database, Queryable } from 'platform-shared-postgres';
import { answerEvent, errorEvent, postTurnRequest, type ConversationSummary, type TurnView } from 'runtime-agnostic-chat-contracts';
import { buildSurface, type SurfaceOptions } from '../a2ui/build-surface.ts';
import { historySurface } from '../a2ui/history-surface.ts';
import type { DataTools } from '../agent/data-tools.ts';
import { runTurn, type TurnOutcome } from '../agent/run-turn.ts';
import { readJson, sendJson } from './body.ts';
import type { Route } from './router.ts';
import { startEventStream, startHeartbeat, writeEvent } from './sse.ts';
import { traceparentOf } from './trace-ids.ts';

/** This service's row in `iam.apps`. */
export const APP_ID = 'platform-chat-app';

export interface TurnsRouteOptions {
  /** The `chat_wrtr_lgn` pool, created on first use. */
  readonly database: () => Promise<Database>;
  /** The model, created on first use. */
  readonly model: () => Ai;
  /**
   * The data tools for one turn, signed for its caller's user and role and its trace; `signal` ends its setup at the
   * turn's deadline or when the client leaves.
   */
  readonly dataTools: (signing: DataSigning, signal: AbortSignal) => Promise<DataTools>;
  readonly appVersion: string;
  readonly promptMaxLength: number;
  readonly agentMaxSteps: number;
  readonly modelTimeoutMs: number;
  /** The currency, the owner's time zone, and the handed-in datasets and actions every surface is built from. */
  readonly surface: SurfaceOptions;
  readonly logger: Logger;
  readonly heartbeatMs?: number;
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
  const { promptMaxLength, agentMaxSteps, modelTimeoutMs, surface, logger, heartbeatMs } = options;
  return {
    method: 'POST',
    path: '/turns',
    handler: async (request, response, { caller, ids }) => {
      const body = await readJson(request, postTurnRequest);
      if (!body.ok) {
        // An empty or blank prompt is the schema's prompt issue; anything else is malformed input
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
          model: options.model(),
          tools,
          prompt,
          actions: surface.actions,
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
      const bundle = bundleOf({ outcome, turnId, conversationId: conversation, isNew, prompt, ids, surface });
      // The turn is written even when the client left: an aborted turn is still recorded (spec.md Edge Cases)
      const saved = await inContext(options, caller.userId, ids, async (tx) => {
        await recordTurn(tx, bundle);
        return getConversation(tx, conversation);
      });
      logger.info('turn', { status: outcome.status, steps: outcome.steps.length, toolCalls: outcome.toolCalls.length, traceId: ids.traceId });
      if (clientGone.signal.aborted) return;

      const row = saved.turns.find((turn) => turn.id === turnId);
      const summary: ConversationSummary = saved.conversation;
      const turn: TurnView = {
        id: turnId,
        prompt,
        status: outcome.status,
        messages: outcome.messages,
        asOf: bundle.turnResults.map((result) => result.asOf).sort().at(-1) ?? null,
        stale: false,
        createdAt: row?.createdAt ?? new Date().toISOString(),
      };
      if (turn.status === 'answered') writeEvent(response, 'answer', answerEvent.parse({ conversation: summary, turn }));
      else writeEvent(response, 'error', errorEvent.parse({ conversation: summary, turn }));
      response.end();
    },
  };
}
