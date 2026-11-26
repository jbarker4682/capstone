import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { failureFields, finDatasets, listDataset, summarizeDataset } from 'platform-shared-fin-data';
import { QueryRefusedError, withDataContext } from 'platform-shared-iam-data';
import type { Logger } from 'platform-shared-logging';
import type { Database, Queryable } from 'platform-shared-postgres';
import { activeTraceIds } from 'platform-shared-tracing';
import { datasetQuery, resultShape, summaryQuery, type DatasetQuery, type ToolResult } from 'runtime-agnostic-shared-data-contracts';

/** This service's row in `iam.apps`, recorded on every read it makes (iam migration 0003). */
export const APP_ID = 'platform-data-mcp-app';

export interface DataToolsContext {
  /** The read-only `fin_rdr_lgn` pool, asked for only when a tool reads, so listing the tools never connects. */
  readonly database: () => Promise<Database>;
  /** Whose rows the tools read: the user the signed internal context names, never a tool argument. */
  readonly userId: string;
  /** The trace the signed context carries, so every read joins the caller's turn. */
  readonly traceId: string;
  readonly appVersion: string;
  readonly tableRowLimit: number;
  readonly logger: Logger;
}

// `content` is what the model reads, `structuredContent` what the chat service renders from (spec 012 mcp-server.md)
const answer = (value: Record<string, unknown>, read: Record<string, unknown> = value): CallToolResult => ({
  content: [{ type: 'text', text: JSON.stringify(read) }],
  structuredContent: value,
});

const refusal = (text: string): CallToolResult => ({ content: [{ type: 'text', text }], isError: true });

/** A page no larger than the cap: asked for more, the model gets the first `limit` rows and the full `totalRows`. */
export function cappedQuery(query: DatasetQuery, limit: number): DatasetQuery {
  return { ...query, page: { ...query.page, size: Math.min(query.page.size, limit) } };
}

/**
 * Registers the three read tools (spec 012 contracts/mcp-server.md; none writes) on one request's server; each call
 * reads in its own transaction for `context.userId`.
 */
export function registerDataTools(server: McpServer, context: DataToolsContext): void {
  const { database, userId, traceId, appVersion, tableRowLimit, logger } = context;

  const read = async (work: (tx: Queryable) => Promise<ToolResult>): Promise<CallToolResult> => {
    // The span of this tool call, when tracing runs; the trace id is always the signed one
    const spanId = activeTraceIds()?.spanId;
    try {
      const result = await withDataContext(await database(), { userId, appId: APP_ID, appVersion, traceId, ...(spanId !== undefined && { spanId }) }, work);
      return answer(result, { ...resultShape(result) });
    } catch (error) {
      // Each logged with the signed trace and the failure fields only, never a value (FR-020)
      if (error instanceof QueryRefusedError) {
        logger.info('data tool refused', { traceId, ...failureFields(error) });
        // The refusal says what is allowed by column key and operator only, never a value sent (fin-data errors.ts),
        // so the model can correct its query
        return refusal(error.message);
      }
      logger.error('data tool failed', { traceId, ...failureFields(error) });
      return refusal('the data query failed');
    }
  };

  server.registerTool(
    'describe_datasets',
    { description: 'Lists the datasets you can query: each column with its role, type, sortable flag, filter operators, aggregates, and unit.' },
    async () => answer({ datasets: finDatasets }),
  );

  server.registerTool(
    'query_dataset',
    {
      // The reply's text is the result's shape (`answer`), so the description says what a model reads, for any client
      description: `Finds rows of one dataset, filtered and sorted by its columns: at most ${tableRowLimit} per result, with totalRows counting every match. The reply holds only the result's shape (resultId, columns, row count), never a row; the same arguments give the same rows again.`,
      inputSchema: datasetQuery,
    },
    async (query) => read((tx) => listDataset(tx, cappedQuery(query, tableRowLimit), { maxPageSize: tableRowLimit })),
  );

  server.registerTool(
    'aggregate_dataset',
    {
      description:
        "Finds totals of one dataset: counts, sums, averages, minimums, or maximums, over every match or per group. The reply holds only the result's shape (resultId, columns, row count), never a value; the same arguments give the same totals again.",
      inputSchema: summaryQuery,
    },
    async (query) => read((tx) => summarizeDataset(tx, query, { maxPageSize: tableRowLimit })),
  );
}
