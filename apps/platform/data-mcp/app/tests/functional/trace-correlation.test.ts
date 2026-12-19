import { randomBytes } from 'node:crypto';
import { LOCAL_USER_ID } from 'platform-shared-iam-data';
import { createLogger } from 'platform-shared-logging';
import { captureLogLines, captureSpans, type ReadableSpan, type SpanCapture } from 'tools-observability';
import { dataMcpTenant, type DataMcpTenant } from './data-mcp-tenant.ts';

// SC-008's data-mcp hop (Phase 7 plan P3 step 5): a request signed with the chat service's traceparent continues that
// trace in its server span, its `mcp.request` span, its reads, and its log lines

const LIMIT = 3;

let mcp: DataMcpTenant;
let capture: SpanCapture;
const logs = captureLogLines();

beforeAll(async () => {
  capture = captureSpans();
  mcp = await dataMcpTenant({
    tableRowLimit: LIMIT,
    expenses: () => [{ userId: LOCAL_USER_ID, spentOn: '2026-10-05', description: 'Groceries', categoryId: 'food', amount: '10.10' }],
    logger: createLogger({ name: 'test', level: 'info', stream: logs.stream }),
  });
});

afterAll(async () => {
  await mcp.close();
  await capture.stop();
});

const hex = (bytes: number): string => randomBytes(bytes).toString('hex');
const named = (spans: readonly ReadableSpan[], name: string) => spans.filter((span) => span.name === name);
const traceIdsOf = (spans: readonly ReadableSpan[]) => new Set(spans.map((span) => span.spanContext().traceId));

// A server span ends after its response is finished, so it can reach the exporter just after the client read the reply
async function spansOnce(ready: (spans: readonly ReadableSpan[]) => boolean, timeoutMs = 5000): Promise<ReadableSpan[]> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const spans = capture.spans();
    if (ready(spans) || Date.now() > deadline) {return spans;}
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

test('a signed request continues the caller trace: its server span, mcp.request under the signed span, its reads and its log lines', async () => {
  const caller = { traceId: hex(16), spanId: hex(8) };
  const client = await mcp.client(LOCAL_USER_ID, `00-${caller.traceId}-${caller.spanId}-01`);
  capture.reset();
  const page = { dataset: 'expenses', filters: [], sort: [], page: { size: LIMIT, after: null } };
  const calls = [
    { name: 'query_dataset', arguments: page },
    // A refused query is what a tool call logs, so it gives a log line to check
    { name: 'query_dataset', arguments: { ...page, sort: [{ column: 'nope', direction: 'asc' }] } },
  ];
  for (const call of calls) {await client.callTool(call);}

  const spans = await spansOnce((all) => named(all, 'POST /mcp').length >= calls.length);
  const servers = named(spans, 'POST /mcp');
  const requests = named(spans, 'mcp.request');
  const reads = spans.filter((span) => span.name.startsWith('db.'));
  expect(servers).toHaveLength(calls.length);
  expect(requests).toHaveLength(calls.length);
  expect(reads.length).toBeGreaterThan(0);
  expect(traceIdsOf([...servers, ...requests, ...reads])).toEqual(new Set([caller.traceId]));
  for (const server of servers) {expect(server.parentSpanContext?.spanId).toBe(caller.spanId);}
  // The signed span id, not the server span's: the reads hang off what the caller signed
  for (const request of requests) {expect(request.parentSpanContext?.spanId).toBe(caller.spanId);}

  const refused = logs.lines().filter((line) => line['message'] === 'data tool refused');
  expect(refused).toHaveLength(1);
  expect(refused[0]?.['traceId']).toBe(caller.traceId);
});
