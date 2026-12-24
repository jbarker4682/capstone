import type { ServerResponse } from 'node:http';
import { turnSource } from 'platform-shared-chat-data';
import { failureFields, QueryRefusedError, withDataContext, withUnitOfWork, type RequestContext, type UnitOfWorkOperation } from 'platform-shared-iam-data';
import type { Logger } from 'platform-shared-logging';
import { DatabaseQueryError, type Database } from 'platform-shared-postgres';
import {
  A2UI_VERSION,
  chatCatalog,
  isShowing,
  partsOf,
  postActionRequest,
  postActionResponse,
  stateDataPath,
  type A2uiServerMessage,
  type FormAction,
  type PlanComponent,
} from 'runtime-agnostic-chat-contracts';
import { fieldMessageKeys, type MessageDescriptor } from 'runtime-agnostic-shared-data-contracts';
import { planComponentId, type SurfaceOptions } from '../a2ui/build-surface.ts';
import { actedStateOf } from '../a2ui/history-surface.ts';
import type { DataTools } from '../agent/data-tools.ts';
import type { PublishedAction } from '../published-actions.ts';
import { readJson, sendJson } from './body.ts';
import { answeredPlanOf, replay, type AnsweredPlan } from './replay.ts';
import type { Route } from './router.ts';
import { traceparentOf } from './trace-ids.ts';
import { APP_ID, type DataSigning } from './turns.ts';

/** The system-create action that records what the user did with a component's action (chat-data `chat.turn_events`). */
export const RECORD_TURN_EVENT = 'recordTurnEvent';

export interface ActionsRouteOptions {
  /** The `chat_wrtr_lgn` pool: reads the turn the action belongs to, and records a cancel as its own group. */
  readonly database: () => Promise<Database>;
  /**
   * The orchestrator login's pool, which runs a submit's unit of work: the action as its domain's writer group, and the
   * turn event as `chat_wrtr_grp`, in one transaction (ADR 0070). The model never reaches it.
   */
  readonly orchestrator: () => Promise<Database>;
  /** The data tools, signed for the caller's user and role and the trace, to replay the turn's reads. */
  readonly dataTools: (signing: DataSigning) => Promise<DataTools>;
  readonly appVersion: string;
  /** The handed-in actions an action must be one of, and what the replayed surface is built from. */
  readonly surface: SurfaceOptions;
  readonly logger: Logger;
}

type Ids = { readonly traceId: string; readonly spanId: string };

// The plan's component the action came from, under the id buildSurface gave it, must be one whose entry shows actions
// of this one's kind, naming this action
function sendsAction(item: PlanComponent | undefined, action: FormAction, published: PublishedAction): boolean {
  if (item === undefined || !isShowing(item.component, 'action') || item.action !== action.name) {return false;}
  return chatCatalog[item.component].shows.actionKinds.includes(published.action.kind);
}

// The ids of the plan's live components, whose state only this route's reply and history set
const liveIds = (plan: AnsweredPlan): Set<string> =>
  new Set(plan.components.flatMap((item, index) => (partsOf(item.component).state === undefined ? [] : [planComponentId(index)])));

// A refusal's field is `values.<key>`; its descriptor names the rule only, never the value. The server names the first
// refused field; the component checks every field before sending, with the same rules
function refusalErrors(error: QueryRefusedError): Record<string, MessageDescriptor> {
  const key = error.field.startsWith('values.') ? error.field.slice('values.'.length) : error.field;
  return { [key]: error.descriptor ?? { id: fieldMessageKeys.Contracts.Data.Fields.Invalid } };
}

// A second event for the same component of a turn breaks the turn event's unique key, the only unique key such a unit
// of work writes; the rollback leaves nothing else written
const isConflict = (error: unknown): boolean => error instanceof DatabaseQueryError && error.code === '23505';

/**
 * `POST /actions` (spec 012 contracts/http-api.md): a component's submit or cancel on the user path. The action must be
 * one the datasets publish, and the turn's plan must have a component showing it at the id that sent it. A submit runs
 * the action and records the turn event in one unit of work on the orchestrator login; a cancel records the event
 * alone, on the chat writer login. A second event for the same component is a `409`. After a submit, the turn's reads
 * are replayed over MCP and the new data returned as `updateDataModel` messages, so the turn's other components update
 * without a model call (FR-005); the reply always carries the component's new state.
 */
export function actionsRoute(options: ActionsRouteOptions): Route {
  const { appVersion, surface, logger } = options;

  return {
    method: 'POST',
    path: '/actions',
    handler: async (request, response, { caller, ids }) => {
      const body = await readJson(request, postActionRequest);
      if (!body.ok) {return sendJson(response, body.status, body.body);}
      const { action } = body.value;
      // Only an action the datasets publish for a user; a system-create action such as recordTurnEvent never is
      const published = surface.actions.get(action.name);
      if (published === undefined) {return sendJson(response, 400, { error: 'invalid_input' });}

      const context: RequestContext = { userId: caller.userId, appId: APP_ID, appVersion, ...ids, timeZone: surface.timeZone };
      const source = await withDataContext(await options.database(), context, (tx) => turnSource(tx, action.surfaceId));
      const plan = answeredPlanOf(source);
      if (source === undefined || plan === undefined) {return sendJson(response, 404, { error: 'not_found' });}
      const item = plan.components.find((_item, index) => planComponentId(index) === action.sourceComponentId);
      if (item === undefined || !sendsAction(item, action, published)) {return sendJson(response, 400, { error: 'invalid_input' });}

      const submitted = action.kind === 'submit';
      // The values are stored only when the whole unit commits, which is only after every value passed its check
      const event: UnitOfWorkOperation = {
        action: RECORD_TURN_EVENT,
        values: {
          turnId: action.surfaceId,
          componentId: action.sourceComponentId,
          kind: submitted ? 'submitted' : 'cancelled',
          actionName: action.name,
          payload: submitted ? action.context : null,
        },
      };
      try {
        if (submitted) {await withUnitOfWork(await options.orchestrator(), context, [{ action: action.name, values: action.context }, event]);}
        else {await withUnitOfWork(await options.database(), context, [event]);}
      } catch (error) {
        if (error instanceof QueryRefusedError) {return refuse(response, logger, ids, refusalErrors(error));}
        if (isConflict(error)) {
          logger.info('action conflict', { name: action.name, traceId: ids.traceId });
          return sendJson(response, 409, { error: 'conflict' });
        }
        // The code and the constraint say why; the message may quote the values, which may be personal (FR-019, FR-020)
        logger.error('action failed', { name: action.name, traceId: ids.traceId, ...failureFields(error) });
        return sendJson(response, 500, { error: 'internal' });
      }

      const path = stateDataPath(action.sourceComponentId, item.component);
      const state: A2uiServerMessage[] =
        path === undefined
          ? []
          : [{ version: A2UI_VERSION, updateDataModel: { surfaceId: action.surfaceId, path, value: actedStateOf({ kind: submitted ? 'submitted' : 'cancelled', payload: action.context }) } }];
      logger.info('action', { name: action.name, kind: action.kind, traceId: ids.traceId });
      // A cancel changed no data, so nothing is read again
      if (!submitted) {return sendJson(response, 200, postActionResponse.parse({ messages: state }));}

      let siblings: A2uiServerMessage[] | undefined;
      let failure: unknown;
      let tools: DataTools | undefined;
      try {
        tools = await options.dataTools({ userId: caller.userId, role: caller.role, traceparent: traceparentOf(ids) });
        // Only the data messages, and none for a live component: the components did not change, and a live one's state
        // is this reply's
        const live = liveIds(plan);
        const replayed = await replay(tools, plan, source, action.surfaceId, surface);
        siblings = replayed?.messages.filter(
          (message) => 'updateDataModel' in message && ![...live].some((id) => message.updateDataModel.path?.startsWith(`/components/${id}/`) === true),
        );
      } catch (error) {
        siblings = undefined;
        failure = error;
      } finally {
        await tools?.close().catch(() => undefined);
      }
      // The record is saved: a 500 would invite a second submit, which the turn event's key would refuse anyway. The
      // other components catch up on the next turn or a Refresh. A replay that read nothing threw nothing, so it has no
      // failure fields
      if (siblings === undefined) {logger.warn('action replay failed', { traceId: ids.traceId, ...(failure !== undefined && failureFields(failure)) });}
      sendJson(response, 200, postActionResponse.parse({ messages: [...state, ...(siblings ?? [])] }));
    },
  };
}

// Field keys only in the log: the values may be personal
function refuse(response: ServerResponse, logger: Logger, ids: Ids, errors: Record<string, MessageDescriptor>): void {
  logger.info('action refused', { fields: Object.keys(errors), traceId: ids.traceId });
  sendJson(response, 400, { error: 'invalid_input', fieldErrors: errors });
}
