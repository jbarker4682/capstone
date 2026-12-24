import { randomBytes } from 'node:crypto';
import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { createReplayCache, verifyInternalContext } from 'platform-shared-iam-data';
import { z } from 'zod';
import { createMcpDataTools } from '../../src/agent/data-tools.ts';
import { RESULT } from './chat-server.ts';

const SECRET = randomBytes(32);
const USER = '00000000-0000-4000-8000-000000000100';
// The stand-in service checks only the signature, so the role is a generated word that fits the role key rule
const ROLE = `role_${randomBytes(4).toString('hex')}`;
const TRACEPARENT = '00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01';

function webHeaders(headers: IncomingHttpHeaders): Headers {
  const web = new Headers();
  for (const [name, value] of Object.entries(headers)) {
    if (typeof value === 'string') {web.append(name, value);}
    else if (Array.isArray(value)) {for (const item of value) {web.append(name, item);}}
  }
  return web;
}

let server: Server;
let url: string;
const verified: { userId: string; role: string }[] = [];

// An SDK server in the test, standing in for platform-data-mcp-app: it checks each signature, as that service does,
// so the transport and the signing are covered end to end without importing the other app
beforeAll(async () => {
  const replayCache = createReplayCache();
  server = createServer((request, response) => {
    // Stateless, as platform-data-mcp-app is: no session stream to open or end
    if (request.method !== 'POST') {
      response.writeHead(405, { allow: 'POST' }).end();
      return;
    }
    void (async () => {
      const chunks: Buffer[] = [];
      for await (const chunk of request) {if (chunk instanceof Buffer) {chunks.push(chunk);}}
      const body = Buffer.concat(chunks);
      const signed = verifyInternalContext(request.headers, { method: 'POST', path: '/mcp', body }, { secrets: [SECRET], replayCache });
      verified.push({ userId: signed.userId, role: signed.role });
      const mcp = new McpServer({ name: 'test-data', version: '0.0.1' });
      mcp.registerTool('query_dataset', { description: 'rows', inputSchema: { dataset: z.string() } }, () => ({
        content: [{ type: 'text', text: JSON.stringify(RESULT) }],
        structuredContent: RESULT,
      }));
      mcp.registerTool('aggregate_dataset', { description: 'refuses', inputSchema: { dataset: z.string() } }, () => ({
        content: [{ type: 'text', text: 'expenses: no such column' }],
        isError: true,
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
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (address === null || typeof address === 'string') {throw new Error('expected a TCP address');}
  url = `http://127.0.0.1:${address.port}/mcp`;
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

test('the MCP data tools list and call over signed Streamable HTTP, for the signed user and role only', async () => {
  const tools = await createMcpDataTools(url, { secret: SECRET, userId: USER, role: ROLE, traceparent: TRACEPARENT });
  try {
    const signal = new AbortController().signal;
    expect((await tools.list(signal)).map((tool) => tool.name).sort()).toEqual(['aggregate_dataset', 'query_dataset']);
    const ok = await tools.call('query_dataset', { dataset: 'expenses' }, signal);
    expect(ok.outcome === 'ok' && ok.result).toEqual(RESULT);
    const refused = await tools.call('aggregate_dataset', { dataset: 'expenses' }, signal);
    expect(refused).toEqual({ outcome: 'refused', content: 'expenses: no such column' });
  } finally {
    await tools.close();
  }
  expect(verified.length).toBeGreaterThan(0);
  expect(new Set(verified.map(({ userId, role }) => `${userId} ${role}`))).toEqual(new Set([`${USER} ${ROLE}`]));
});

test('a request signed with another secret is refused', async () => {
  await expect(createMcpDataTools(url, { secret: randomBytes(32), userId: USER, role: ROLE, traceparent: TRACEPARENT })).rejects.toThrow();
});
