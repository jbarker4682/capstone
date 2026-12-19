import { ConversationNotFoundError, getConversation, listConversations, softDeleteConversation, type TurnRow } from 'platform-shared-chat-data';
import { withDataContext } from 'platform-shared-iam-data';
import type { Database, Queryable } from 'platform-shared-postgres';
import { a2uiServerMessage, getConversationResponse, listConversationsResponse, type TurnView } from 'runtime-agnostic-chat-contracts';
import { datasetQuery, summaryQuery } from 'runtime-agnostic-shared-data-contracts';
import { z } from 'zod';
import type { SurfaceOptions } from '../a2ui/build-surface.ts';
import { historySurface } from '../a2ui/history-surface.ts';
import { sendJson } from './body.ts';
import { latestIso } from './latest-iso.ts';
import { answeredPlan } from './replay.ts';
import type { Route } from './router.ts';
import { APP_ID } from './turns.ts';

/** A dataset's change events since a time, oldest first; it checks the dataset itself (its input is unread). */
export type ChangesReader = (tx: Queryable, input: { readonly dataset: string; readonly since: string }) => Promise<readonly { readonly at: string }[]>;

export interface ConversationsRouteOptions {
  /** The `chat_wrtr_lgn` pool. */
  readonly database: () => Promise<Database>;
  /** The pool of the login that reads the change events that make a snapshot stale. */
  readonly reader: () => Promise<Database>;
  /** The reader the composition point hands in. */
  readonly changesSince: ChangesReader;
  readonly appVersion: string;
  /** How history rebuilds a component the user acted on. */
  readonly surface: SurfaceOptions;
}

/** A turn as the API shows it, before its messages are checked against the A2UI schema on the way out. */
export type TurnViewInput = Omit<TurnView, 'messages'> & { readonly messages: readonly unknown[] };

type Ids = { readonly traceId: string; readonly spanId: string };

// A stored result's query, the one part of it read here. Only the query is checked, so a result saved before a later
// field of the result contract (a column's message key, #328) still names its dataset
const storedQuery = z.object({ query: z.union([datasetQuery, summaryQuery]) });

// The dataset a stored result read, from its own query; a result whose query no longer parses names none
function datasetOf(result: TurnRow['results'][number]): string | undefined {
  const parsed = storedQuery.safeParse(result.toolResult);
  return parsed.success ? parsed.data.query.dataset : undefined;
}

/** Per dataset the turns read, the oldest snapshot time: change events after it are the ones that can make a turn stale. */
export function oldestSnapshots(turns: readonly TurnRow[]): Map<string, string> {
  const oldest = new Map<string, string>();
  for (const result of turns.flatMap((turn) => turn.results)) {
    const dataset = datasetOf(result);
    if (dataset === undefined) {continue;}
    const current = oldest.get(dataset);
    if (current === undefined || Date.parse(result.asOf) < Date.parse(current)) {oldest.set(dataset, result.asOf);}
  }
  return oldest;
}

// What a saved turn shows: its stored answer with no live component, and each one the user acted on, read-only (ADR 0069).
// Messages that no longer parse are left as they are, for the response check to refuse
function shownMessages(turn: TurnRow, surface: SurfaceOptions): readonly unknown[] {
  const stored = a2uiServerMessage.array().safeParse(turn.messages);
  return stored.success ? historySurface(stored.data, answeredPlan(turn.presentationPlan), turn.events, turn.id, surface) : turn.messages;
}

/**
 * Each turn as the API shows it: its saved messages as history shows them, its newest snapshot time, and `stale` when a
 * dataset one of its results read changed after that result's snapshot (data-model.md `turn_results.as_of`). Times
 * are compared as instants, since the database and the tool results may write the same instant differently.
 */
export function staleTurns(turns: readonly TurnRow[], latestChange: ReadonlyMap<string, string>, surface: SurfaceOptions): TurnViewInput[] {
  return turns.map((turn) => {
    const stale = turn.results.some((result) => {
      const dataset = datasetOf(result);
      const changed = dataset === undefined ? undefined : latestChange.get(dataset);
      return changed !== undefined && Date.parse(changed) > Date.parse(result.asOf);
    });
    return {
      id: turn.id,
      prompt: turn.prompt,
      status: turn.status,
      messages: shownMessages(turn, surface),
      asOf: latestIso(turn.results.map((result) => result.asOf)),
      stale,
      createdAt: turn.createdAt,
    };
  });
}

/**
 * `GET /conversations`, `GET /conversations/:id` and `DELETE /conversations/:id` (spec 012 contracts/http-api.md),
 * each scoped to the acting owner by row-level security: another owner's conversation reads as not found.
 */
export function conversationsRoutes(options: ConversationsRouteOptions): Route[] {
  const { appVersion } = options;
  const inContext = <T>(database: Database, ownerId: string, ids: Ids, work: (tx: Queryable) => Promise<T>): Promise<T> =>
    withDataContext(database, { userId: ownerId, appId: APP_ID, appVersion, ...ids }, work);
  const notFound = <T>(work: Promise<T>): Promise<T | undefined> =>
    work.catch((error: unknown) => {
      if (error instanceof ConversationNotFoundError) {return undefined;}
      throw error;
    });

  // The newest change per dataset since its oldest snapshot, read as the owner sees the change rows
  async function latestChanges(ownerId: string, ids: Ids, oldest: ReadonlyMap<string, string>): Promise<Map<string, string>> {
    const latest = new Map<string, string>();
    if (oldest.size === 0) {return latest;}
    await inContext(await options.reader(), ownerId, ids, async (tx) => {
      for (const [dataset, since] of oldest) {
        const last = (await options.changesSince(tx, { dataset, since })).at(-1);
        if (last !== undefined) {latest.set(dataset, last.at);}
      }
    });
    return latest;
  }

  return [
    {
      method: 'GET',
      path: '/conversations',
      handler: async (_request, response, { caller, ids }) => {
        const conversations = await inContext(await options.database(), caller.userId, ids, (tx) => listConversations(tx));
        sendJson(response, 200, listConversationsResponse.parse({ conversations }));
      },
    },
    {
      method: 'GET',
      path: '/conversations/:id',
      handler: async (_request, response, { caller, params, ids }) => {
        const saved = await notFound(inContext(await options.database(), caller.userId, ids, (tx) => getConversation(tx, params['id'] ?? '')));
        if (saved === undefined) {return sendJson(response, 404, { error: 'not_found' });}
        const latest = await latestChanges(caller.userId, ids, oldestSnapshots(saved.turns));
        sendJson(response, 200, getConversationResponse.parse({ conversation: saved.conversation, turns: staleTurns(saved.turns, latest, options.surface) }));
      },
    },
    {
      method: 'DELETE',
      path: '/conversations/:id',
      handler: async (_request, response, { caller, params, ids }) => {
        // The change row is the database's: its trigger writes it in this transaction, with this request's trace
        const deleted = await notFound(inContext(await options.database(), caller.userId, ids, (tx) => softDeleteConversation(tx, params['id'] ?? '').then(() => true)));
        if (deleted === undefined) {return sendJson(response, 404, { error: 'not_found' });}
        response.writeHead(204);
        response.end();
      },
    },
  ];
}
