import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { greet } from 'sample-lib';
import { z } from 'zod';

const port = Number(process.env['PORT'] ?? 3000);

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
}

function createMcpServer(): McpServer {
  const server = new McpServer({ name: 'sample-service', version: '0.0.1' });
  server.registerTool(
    'greet',
    { description: 'Greets a person by name', inputSchema: { name: z.string() } },
    ({ name }) => ({ content: [{ type: 'text', text: greet(name) }] }),
  );
  return server;
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {chunks.push(Buffer.from(chunk as Uint8Array));}
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

// Stateless Streamable HTTP: a fresh server and transport per request, no session ids
async function handleMcp(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const server = createMcpServer();
  const transport = new StreamableHTTPServerTransport({});
  res.on('close', () => {
    void transport.close();
    void server.close();
  });
  await server.connect(transport);
  await transport.handleRequest(req, res, await readJson(req));
}

createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  if (url.pathname === '/api/greeting' && req.method === 'GET') {
    try {
      sendJson(res, 200, { message: greet(url.searchParams.get('name')) });
    } catch {
      sendJson(res, 400, { error: 'name is required' });
    }
    return;
  }
  if (url.pathname === '/mcp') {
    if (req.method !== 'POST') {
      sendJson(res, 405, { jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed' }, id: null });
      return;
    }
    handleMcp(req, res).catch(() => {
      if (!res.headersSent) {sendJson(res, 500, { error: 'internal error' });}
    });
    return;
  }
  sendJson(res, 404, { error: 'not found' });
}).listen(port, '127.0.0.1', () => {
  console.log(`listening on ${port}`);
});
