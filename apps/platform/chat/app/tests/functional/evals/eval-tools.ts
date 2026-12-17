import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { finDatasets, listDataset, summarizeDataset } from 'platform-shared-fin-data';
import { QueryRefusedError, withDataContext } from 'platform-shared-iam-data';
import type { Database, Queryable } from 'platform-shared-postgres';
import { FAKE_MODEL, type AgentInvocationType, type ClientResponse, type ServiceProviderClient } from 'platform-shared-service-providers';
import { PRESENTATION_PLAN_FORMAT } from 'runtime-agnostic-chat-contracts';
import { datasetQuery, resultShape, summaryQuery, type ToolResult } from 'runtime-agnostic-shared-data-contracts';
import { z } from 'zod';
import type { DataTools, ToolOutcome } from '../../../src/agent/data-tools.ts';
import { dateMessage, PLAN_PROMPT, TOOLS_PROMPT } from '../../../src/agent/prompts.ts';

// The eval's own data tools (Phase 7 plan Q8): platform-data-mcp-app's three read tools (its src/data-tools.ts), read
// in-process on the fin_rdr_lgn login, with the descriptions and schemas that service lists. Moving that tool table
// into a shared library, so there is one copy, is the Backlog issue Q8 opened

/** The app id platform-data-mcp-app reads as, so the eval's reads are recorded as that service's. */
const DATA_APP_ID = 'platform-data-mcp-app';

// As the MCP SDK lists a zod v4 input schema (server/zod-json-schema-compat.js) and a tool without one (server/mcp.js)
const inputSchema = (schema: z.ZodType): Record<string, unknown> => z.toJSONSchema(schema, { target: 'draft-7', io: 'input' });
const NO_INPUT: Record<string, unknown> = { type: 'object', properties: {} };

function definitions(tableRowLimit: number): AgentInvocationType[] {
  return [
    {
      name: 'describe_datasets',
      description: 'Lists the datasets you can query: each column with its role, type, sortable flag, filter operators, aggregates, and unit.',
      parameters: NO_INPUT,
    },
    {
      name: 'query_dataset',
      description: `Finds rows of one dataset, filtered and sorted by its columns: at most ${tableRowLimit} per result, with totalRows counting every match. The reply holds only the result's shape (resultId, columns, row count), never a row; the same arguments give the same rows again.`,
      parameters: inputSchema(datasetQuery),
    },
    {
      name: 'aggregate_dataset',
      description:
        "Finds totals of one dataset: counts, sums, averages, minimums, or maximums, over every match or per group. The reply holds only the result's shape (resultId, columns, row count), never a value; the same arguments give the same totals again.",
      parameters: inputSchema(summaryQuery),
    },
  ];
}

/** The eval's tools, which also keep each result they returned. */
export interface EvalTools extends DataTools {
  /** Every result an `ok` call returned since the last reset, oldest first: the order the plan request lists them in. */
  results(): readonly ToolResult[];
  reset(): void;
}

export interface EvalToolsOptions {
  /** The read-only `fin_rdr_lgn` pool. */
  readonly database: Database;
  readonly userId: string;
  readonly tableRowLimit: number;
}

const issuesOf = (error: z.ZodError): string => error.issues.map((issue) => `${issue.path.map(String).join('.') || 'arguments'}: ${issue.message}`).join('; ');

export function createEvalTools({ database, userId, tableRowLimit }: EvalToolsOptions): EvalTools {
  const offered = definitions(tableRowLimit);
  let results: ToolResult[] = [];

  // Each call reads in its own transaction for the user, as the service's tools do; a refusal names what is allowed.
  // The model is shown the result's shape, never its row values, as the data service's text content is (F1)
  const read = async (work: (tx: Queryable) => Promise<ToolResult>): Promise<ToolOutcome> => {
    const traceId = randomBytes(16).toString('hex');
    try {
      const result = await withDataContext(database, { userId, appId: DATA_APP_ID, appVersion: '0.0.1', traceId }, work);
      results.push(result);
      return { outcome: 'ok', content: JSON.stringify(resultShape(result)), result };
    } catch (error) {
      if (error instanceof QueryRefusedError) return { outcome: 'refused', content: error.message };
      return { outcome: 'refused', content: 'the data query failed' };
    }
  };

  return {
    list: async () => offered,
    async call(name, args) {
      if (name === 'describe_datasets') return { outcome: 'ok', content: JSON.stringify({ datasets: finDatasets }), result: undefined };
      if (name === 'query_dataset') {
        const query = datasetQuery.safeParse(args);
        if (!query.success) return { outcome: 'refused', content: `Invalid arguments for tool ${name}: ${issuesOf(query.error)}` };
        // The service's cap: asked for more, the model gets the first rows and the full totalRows
        const capped = { ...query.data, page: { ...query.data.page, size: Math.min(query.data.page.size, tableRowLimit) } };
        return read((tx) => listDataset(tx, capped, { maxPageSize: tableRowLimit }));
      }
      if (name === 'aggregate_dataset') {
        const query = summaryQuery.safeParse(args);
        if (!query.success) return { outcome: 'refused', content: `Invalid arguments for tool ${name}: ${issuesOf(query.error)}` };
        return read((tx) => summarizeDataset(tx, query.data, { maxPageSize: tableRowLimit }));
      }
      return { outcome: 'refused', content: `there is no tool named ${name}` };
    },
    close: async () => undefined,
    results: () => results,
    reset: () => {
      results = [];
    },
  };
}

/**
 * What the model was shown, hashed: a recording made against anything else no longer replays what a model would say.
 * `day` is the eval's day and the service's time zone, which the turn's date message is made from.
 */
export async function fingerprintOf(tools: DataTools, day: { readonly today: string; readonly timeZone: string }): Promise<string> {
  const shown = {
    TOOLS_PROMPT,
    DATE_MESSAGE: dateMessage(day.today, day.timeZone),
    PLAN_PROMPT,
    tools: await tools.list(new AbortController().signal),
    format: PRESENTATION_PLAN_FORMAT,
  };
  return createHash('sha256').update(JSON.stringify(shown)).digest('hex');
}

/** One model reply as recorded: result ids in a plan stand as `<result:N>`, the Nth result of the turn. */
export interface RecordedReply {
  readonly content: string;
  readonly toolCalls: readonly { readonly name: string; readonly arguments: unknown }[];
}

/** A real model's replies for one case (Phase 7 plan P4 step 1), made by `evals-live` and committed by hand. */
export interface Recording {
  readonly caseId: string;
  readonly evalSetVersion: number;
  readonly provider: string;
  readonly model: string;
  /** `YYYY-MM-DD`. */
  readonly recordedOn: string;
  readonly fingerprint: string;
  readonly replies: readonly RecordedReply[];
}

// Real reads make a new resultId on every call, so a recorded plan names results by position and gets today's ids back
const encode = (content: string, results: readonly ToolResult[]): string =>
  results.reduce((text, result, index) => text.replaceAll(result.resultId, `<result:${index}>`), content);

const decode = (content: string, results: readonly ToolResult[]): string =>
  content.replace(/<result:(\d+)>/g, (token, index: string) => results[Number(index)]?.resultId ?? token);

/**
 * A model that answers each call with the recording's next reply; a recording that runs out fails the call. It calls
 * no model, so its traits are the stand-in's, and each step records the recorded model's key.
 */
export function replayModel(recording: Recording, tools: EvalTools): ServiceProviderClient {
  const replies = [...recording.replies];
  return {
    languageModel: FAKE_MODEL,
    providerModelKey: recording.model,
    async chat() {
      const reply = replies.shift();
      if (reply === undefined) throw new Error(`the recording of ${recording.caseId} has no more replies: re-record it`);
      return {
        content: decode(reply.content, tools.results()),
        toolCalls: reply.toolCalls.map((call) => ({ id: randomUUID(), name: call.name, arguments: call.arguments })),
      };
    },
  };
}

/** A real model whose every reply is kept, encoded for a recording. */
export function recordingModel(model: ServiceProviderClient, tools: EvalTools): { readonly client: ServiceProviderClient; replies(): readonly RecordedReply[] } {
  const replies: RecordedReply[] = [];
  return {
    client: {
      languageModel: model.languageModel,
      providerModelKey: model.providerModelKey,
      async chat(request): Promise<ClientResponse> {
        const reply = await model.chat(request);
        replies.push({
          content: encode(reply.content, tools.results()),
          toolCalls: reply.toolCalls.map((call) => ({ name: call.name, arguments: call.arguments })),
        });
        return reply;
      },
    },
    replies: () => replies,
  };
}
