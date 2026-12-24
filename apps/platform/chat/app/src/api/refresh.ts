import { turnSource } from 'platform-shared-chat-data';
import { failureFields, withDataContext } from 'platform-shared-iam-data';
import type { Logger } from 'platform-shared-logging';
import type { Database } from 'platform-shared-postgres';
import { refreshTurnResponse } from 'runtime-agnostic-chat-contracts';
import type { SurfaceOptions } from '../a2ui/build-surface.ts';
import { historySurface } from '../a2ui/history-surface.ts';
import type { DataTools } from '../agent/data-tools.ts';
import { sendJson } from './body.ts';
import { answeredPlanOf, replay, type Replayed } from './replay.ts';
import type { Route } from './router.ts';
import { traceparentOf } from './trace-ids.ts';
import { APP_ID, type DataSigning } from './turns.ts';

export interface RefreshRouteOptions {
  /** The `chat_wrtr_lgn` pool, which reads the turn to refresh. */
  readonly database: () => Promise<Database>;
  /** The data tools, signed for the caller's user and role and the trace, to replay the turn's reads. */
  readonly dataTools: (signing: DataSigning) => Promise<DataTools>;
  readonly appVersion: string;
  /** What the rebuilt surface is built from. */
  readonly surface: SurfaceOptions;
  readonly logger: Logger;
}

/**
 * `POST /turns/:id/refresh` (spec 012 contracts/http-api.md, FR-007a): the turn's stored reads again over MCP and its
 * surface rebuilt from the fresh results, with no live component: each one the user acted on shows read-only, as
 * history does (ADR 0069). No model call, and no `chat` row is written (FR-027): the refresh is recorded only in the
 * log, with its trace id.
 */
export function refreshRoute(options: RefreshRouteOptions): Route {
  const { appVersion, surface, logger } = options;
  return {
    method: 'POST',
    path: '/turns/:id/refresh',
    handler: async (_request, response, { caller, params, ids }) => {
      const turnId = params['id'] ?? '';
      const source = await withDataContext(await options.database(), { userId: caller.userId, appId: APP_ID, appVersion, ...ids }, (tx) => turnSource(tx, turnId));
      const plan = answeredPlanOf(source);
      // An unknown, another owner's, or an unanswered turn alike (FR-016)
      if (source === undefined || plan === undefined) {return sendJson(response, 404, { error: 'not_found' });}

      let replayed: Replayed | undefined;
      let failure: unknown;
      let tools: DataTools | undefined;
      try {
        tools = await options.dataTools({ userId: caller.userId, role: caller.role, traceparent: traceparentOf(ids) });
        replayed = await replay(tools, plan, source, turnId, surface);
      } catch (error) {
        replayed = undefined;
        failure = error;
      } finally {
        await tools?.close().catch(() => undefined);
      }
      // Nothing was saved, so the user can simply try again. A replay that read nothing threw nothing, so it has no
      // failure fields
      if (replayed === undefined) {
        logger.warn('refresh failed', { traceId: ids.traceId, ...(failure !== undefined && failureFields(failure)) });
        return sendJson(response, 500, { error: 'internal' });
      }
      logger.info('refresh', { traceId: ids.traceId });
      const messages = historySurface(replayed.messages, plan, source.events, turnId, surface);
      const turn = { id: turnId, prompt: source.prompt, status: 'answered', messages, asOf: replayed.asOf, stale: false, createdAt: source.createdAt };
      sendJson(response, 200, refreshTurnResponse.parse({ turn }));
    },
  };
}
