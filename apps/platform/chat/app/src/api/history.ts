import { failureFields, QueryRefusedError, withDataContext } from 'platform-shared-iam-data';
import type { Logger } from 'platform-shared-logging';
import type { Database, Queryable } from 'platform-shared-postgres';
import { rowHistoryResponse } from 'runtime-agnostic-chat-contracts';
import type { HistoryEvent } from 'runtime-agnostic-shared-data-contracts';
import type { Datasets } from '../published-actions.ts';
import { sendJson } from './body.ts';
import type { Route } from './router.ts';
import { APP_ID } from './turns.ts';

/** Reads one row's change events, oldest first; it checks the dataset and handle itself (its input is unread). */
export type RowHistoryReader = (tx: Queryable, input: { readonly dataset: string; readonly ref: string }) => Promise<HistoryEvent[]>;

export interface HistoryRouteOptions {
  /** The pool of the login that reads the change tables: row-level security keeps the events to the owner's records. */
  readonly reader: () => Promise<Database>;
  /** The datasets, by name: only one whose metadata keeps a history is served. */
  readonly datasets: Datasets;
  /** The reader the composition point hands in. */
  readonly readHistory: RowHistoryReader;
  readonly appVersion: string;
  readonly logger: Logger;
}

/**
 * `GET /datasets/:historySource/rows/:ref/history` (spec 012 contracts/http-api.md, FR-007a): one row's change events,
 * oldest first, for a dataset whose metadata keeps a history (a DataTable's `historySource`). Any other dataset, a
 * malformed handle, another owner's row, and an unknown one all answer 404: an existing row always has its `created`
 * event, so an empty history means the owner has no such row.
 */
export function historyRoute(options: HistoryRouteOptions): Route {
  const { datasets, appVersion, logger } = options;
  return {
    method: 'GET',
    path: '/datasets/:historySource/rows/:ref/history',
    handler: async (_request, response, { caller, params, ids }) => {
      const dataset = params['historySource'] ?? '';
      if (!Object.hasOwn(datasets, dataset) || datasets[dataset]?.history !== true) {return sendJson(response, 404, { error: 'not_found' });}
      let events: HistoryEvent[];
      try {
        events = await withDataContext(await options.reader(), { userId: caller.userId, appId: APP_ID, appVersion, ...ids }, (tx) =>
          options.readHistory(tx, { dataset, ref: params['ref'] ?? '' }),
        );
      } catch (error) {
        if (!(error instanceof QueryRefusedError)) {throw error;}
        // The rule only, never the handle the caller sent (FR-020)
        logger.info('history refused', { traceId: ids.traceId, ...failureFields(error) });
        return sendJson(response, 404, { error: 'not_found' });
      }
      if (events.length === 0) {return sendJson(response, 404, { error: 'not_found' });}
      sendJson(response, 200, rowHistoryResponse.parse({ events }));
    },
  };
}
