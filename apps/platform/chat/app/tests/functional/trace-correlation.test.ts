import { randomBytes } from 'node:crypto';
import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { AI_MODEL, AI_PROVIDER, createAi, selectAi } from 'platform-shared-ai';
import { providers } from 'platform-shared-ai-providers';
import { ROLE_KEYS } from 'platform-shared-fin-data';
import { createReplayCache, verifyInternalContext } from 'platform-shared-iam-data';
import { createMemorySecretSource } from 'platform-shared-secrets';
import { answerEvent } from 'runtime-agnostic-chat-contracts';
import type { ChatResponse } from 'runtime-agnostic-shared-model-contracts';
import { captureSpans, type ReadableSpan, type SpanCapture } from 'tools-observability';
import { z } from 'zod';
import { createMcpDataTools } from '../../src/agent/data-tools.ts';
import { turnsRoute } from '../../src/api/turns.ts';
import { createAppServer, TRACEPARENT_HEADER } from '../../src/server.ts';
import { callTool, chatTenant, done, localAuthOf, parseEvents, quiet, RESULT, SURFACE_OPTIONS, tablePlan, type ChatTenant } from './chat-server.ts';

// SC-008's chat hop (Phase 7 plan P3 step 5): a turn posted with the browser's traceparent continues that trace in the
// service's server span, its model and database spans, the signed MCP requests, and the rows it writes. The model and
// the data service are the real clients, against stand-ins in this test

const SECRET = randomBytes(32);
// The fake model the ollama provider lists, reached through the provider registry as cli.ts reaches it
const MODEL = 'fake-model';
const SCRIPT: readonly ChatResponse[] = [callTool(), done, tablePlan];

let chat: ChatTenant;
let capture: SpanCapture;
const servers: Server[] = [];
let chatUrl: string;
const replies: ChatResponse[] = [];
const received: { signed: string; role: string; plain: IncomingHttpHeaders[string] }[] = [];

async function listen(server: Server): Promise<string> {
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (address === null || typeof address === 'string') {throw new Error('expected a TCP address');}
  return `http://127.0.0.1:${address.port}`;
}

function webHeaders(headers: IncomingHttpHeaders): Headers {
  const web = new Headers();
  for (const [name, value] of Object.entries(headers)) {
    if (typeof value === 'string') {web.append(name, value);}
    else if (Array.isArray(value)) {for (const item of value) {web.append(name, item);}}
  }
  return web;
}

// Ollama's non-streamed `/api/chat` reply, which the ollama provider reads (platform-shared-ai-providers src/ollama/client.ts replyOf)
const ollamaReply = ({ content, toolCalls }: ChatResponse) => ({
  model: MODEL,
  created_at: new Date().toISOString(),
  message: { role: 'assistant', content, tool_calls: toolCalls.map((call) => ({ function: { name: call.name, arguments: call.arguments } })) },
  done: true,
  done_reason: 'stop',
});

const ollama = createServer((request, response) => {
  request.resume();
  request.on('end', () => {
    const reply = replies.shift();
    if (request.method !== 'POST' || request.url !== '/api/chat' || reply === undefined) {
      response.writeHead(500).end();
      return;
    }
    response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(ollamaReply(reply)));
  });
});

// Checks each signature as platform-data-mcp-app does, and keeps the traceparent it carried both ways
const replayCache = createReplayCache();
const dataMcp = createServer((request, response) => {
  void (async () => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) {if (chunk instanceof Buffer) {chunks.push(chunk);}}
    const body = Buffer.concat(chunks);
    const signed = verifyInternalContext(request.headers, { method: 'POST', path: '/mcp', body }, { secrets: [SECRET], replayCache });
    received.push({ signed: signed.traceparent, role: signed.role, plain: request.headers[TRACEPARENT_HEADER] });
    const mcp = new McpServer({ name: 'test-data', version: '0.0.1' });
    mcp.registerTool('query_dataset', { description: 'rows', inputSchema: { dataset: z.string() } }, () => ({
      content: [{ type: 'text', text: JSON.stringify(RESULT) }],
      structuredContent: RESULT,
    }));
    const transport = new WebStandardStreamableHTTPServerTransport({ enableJsonResponse: true });
    await mcp.connect(transport);
    const reply = await transport.handleRequest(new Request('http://localhost/mcp', { method: 'POST', headers: webHeaders(request.headers) }), {
      parsedBody: JSON.parse(body.toString('utf8')),
    });
    response.writeHead(reply.status, Object.fromEntries(reply.headers));
    response.end(Buffer.from(await reply.arrayBuffer()));
    await transport.close();
    await mcp.close();
  })().catch(() => {
    response.writeHead(401).end();
  });
});

beforeAll(async () => {
  capture = captureSpans();
  chat = await chatTenant();
  const ollamaUrl = await listen(ollama);
  const mcpUrl = `${await listen(dataMcp)}/mcp`;
  const selected = selectAi({ [AI_PROVIDER]: 'ollama', [AI_MODEL]: MODEL, OLLAMA_HOST: ollamaUrl }, providers);
  if ('errors' in selected) {throw new Error(selected.errors.join('; '));}
  const ai = createAi(selected.choice, { secrets: createMemorySecretSource({}), timeoutMs: 5000 });
  const route = turnsRoute({
    database: () => Promise.resolve(chat.chatApp),
    model: () => ai,
    // As cli.ts wires it: the tools signed for the resolved caller's user and role, and the trace
    dataTools: async (signing) => createMcpDataTools(mcpUrl, { ...signing, secret: SECRET }),
    appVersion: '0.0.1',
    promptMaxLength: 2000,
    agentMaxSteps: 3,
    modelTimeoutMs: 5000,
    modelCallsPerDay: () => Promise.resolve(Number.MAX_SAFE_INTEGER),
    surface: SURFACE_OPTIONS,
    logger: quiet(),
  });
  chatUrl = await listen(createAppServer({ logger: quiet(), resolveCaller: localAuthOf(chat).resolve, routes: [route] }));
});

afterAll(async () => {
  for (const server of servers) {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
  await chat.close();
  await capture.stop();
});

const hex = (bytes: number): string => randomBytes(bytes).toString('hex');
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

test('a turn continues the browser trace through its model and database spans, the signed MCP requests, and its rows', async () => {
  const browser = { traceId: hex(16), spanId: hex(8) };
  replies.push(...SCRIPT);
  capture.reset();
  const reply = await fetch(new URL('/turns', chatUrl), {
    method: 'POST',
    headers: { 'content-type': 'application/json', [TRACEPARENT_HEADER]: `00-${browser.traceId}-${browser.spanId}-01` },
    body: JSON.stringify({ prompt: 'Show my expenses' }),
  });
  const answer = answerEvent.parse(parseEvents(await reply.text()).at(-1)?.data);

  const spans = await spansOnce((all) => all.some((span) => span.name === 'POST /turns'));
  const server = spans.find((span) => span.name === 'POST /turns');
  expect(server?.spanContext().traceId).toBe(browser.traceId);
  expect(server?.parentSpanContext?.spanId).toBe(browser.spanId);
  const models = spans.filter((span) => span.name === `chat ${MODEL}`);
  const queries = spans.filter((span) => span.name.startsWith('db.'));
  expect(models).toHaveLength(SCRIPT.length);
  expect(queries.length).toBeGreaterThan(0);
  expect(traceIdsOf([...models, ...queries])).toEqual(new Set([browser.traceId]));

  // What the service signs is its own server span, the one the response echoes, in the context and the plain header
  const echoed = reply.headers.get(TRACEPARENT_HEADER);
  expect(echoed?.split('-')[1]).toBe(browser.traceId);
  expect(received.length).toBeGreaterThan(0);
  expect(new Set(received.map((request) => request.signed))).toEqual(new Set([echoed]));
  expect(new Set(received.map((request) => request.plain))).toEqual(new Set([echoed]));
  // Every request carries the one role on the owner's profile, a role with access in fin
  const signedRoles = new Set(received.map((request) => request.role));
  expect(signedRoles.size).toBe(1);
  for (const role of signedRoles) {expect(ROLE_KEYS).toContain(role);}

  const rows = (await chat.trail({ conversationId: answer.conversation.id })).filter((event) => event.table === 'turns' || event.table === 'agent_steps');
  expect(new Set(rows.map((event) => event.table))).toEqual(new Set(['turns', 'agent_steps']));
  expect(new Set(rows.map((event) => event.traceId))).toEqual(new Set([browser.traceId]));
});
