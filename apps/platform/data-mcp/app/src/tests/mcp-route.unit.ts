import { randomBytes } from 'node:crypto';
import type { Server } from 'node:http';
import { Writable } from 'node:stream';
import { ROLE_KEYS, roleAccessOf } from 'platform-shared-fin-data';
import { createReplayCache, signInternalContext, type InternalContextHeaders } from 'platform-shared-iam-data';
import { createLogger } from 'platform-shared-logging';
import type { Database } from 'platform-shared-postgres';
import { BODY_LIMIT_BYTES, MCP_PATH, mcpRoute } from '../mcp-route.ts';
import { createAppServer } from '../server.ts';

const SECRET = randomBytes(32);
const USER = '00000000-0000-4000-8000-000000000100';
const TRACEPARENT = '00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01';
const NOW = 1_800_000_000_000;
// A role with access in fin, and a generated word that fits the role key rule but has none
const [ROLE] = ROLE_KEYS;
const NOT_A_ROLE = `role_${randomBytes(4).toString('hex')}`;
const INITIALIZE = JSON.stringify({
  jsonrpc: '2.0',
  id: 1,
  method: 'initialize',
  params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '0.0.1' } },
});

const quiet = () => createLogger({ name: 'test', level: 'error', stream: new Writable({ write: (_chunk, _encoding, done) => done() }) });

let server: Server;
let base: string;
let databaseUsed: boolean;

beforeEach(async () => {
  databaseUsed = false;
  const route = mcpRoute({
    secrets: async () => [SECRET],
    // Every refusal below happens before a tool runs, so the database is never reached
    database: (): Promise<Database> => {
      databaseUsed = true;
      return Promise.reject(new Error('the database was used'));
    },
    replayCache: createReplayCache(),
    // As main.ts composes it: fin's role access, derived from its schema declaration
    roleAccess: roleAccessOf,
    appVersion: '0.0.1',
    tableRowLimit: 3,
    logger: quiet(),
    now: () => NOW,
  });
  server = createAppServer({ logger: quiet(), routes: { [MCP_PATH]: route } });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (address === null || typeof address === 'string') {throw new Error('expected a TCP address');}
  base = `http://127.0.0.1:${address.port}`;
});

afterEach(() => {
  server.closeAllConnections();
  server.close();
});

const sign = (body: string, options: { now?: number; nonce?: string; role?: string } = {}): InternalContextHeaders => {
  const { role = ROLE ?? '', ...signing } = options;
  return signInternalContext({ userId: USER, role, traceparent: TRACEPARENT, method: 'POST', path: MCP_PATH, body }, { secret: SECRET, now: NOW, ...signing });
};

const post = (body: string, headers: Record<string, string>) =>
  fetch(`${base}${MCP_PATH}`, { method: 'POST', body, headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...headers } });

describe('POST /mcp refusals', () => {
  it.each(['GET', 'DELETE'])('answers %s with 405 and Allow: POST', async (method) => {
    const response = await fetch(`${base}${MCP_PATH}`, { method });
    expect(response.status).toBe(405);
    expect(response.headers.get('allow')).toBe('POST');
  });

  it('refuses a request without the signed context with 401', async () => {
    const response = await post(INITIALIZE, {});
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: 'missing_header' });
  });

  it('refuses a body other than the one signed with 403', async () => {
    const response = await post(INITIALIZE.replace('"test"', '"evil"'), { ...sign(INITIALIZE) });
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: 'request_mismatch' });
  });

  it('refuses a context signed outside the time window with 403', async () => {
    const response = await post(INITIALIZE, { ...sign(INITIALIZE, { now: NOW - 120_000 }) });
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: 'expired' });
  });

  it('refuses a replayed request with 403', async () => {
    const headers = { ...sign(INITIALIZE, { nonce: 'once' }) };
    expect((await post(INITIALIZE, headers)).status).toBe(200);
    const replay = await post(INITIALIZE, headers);
    expect(replay.status).toBe(403);
    expect(await replay.json()).toEqual({ error: 'replayed' });
  });

  it('refuses a signed body that is not JSON with 400', async () => {
    const response = await post('{not json', { ...sign('{not json') });
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'invalid_input' });
  });

  it.each(ROLE_KEYS)('lets a context signed for %s, a role with access, through the role check', async (role) => {
    expect((await post(INITIALIZE, { ...sign(INITIALIZE, { role }) })).status).toBe(200);
  });

  it('refuses a role with no access with 403 unknown_role', async () => {
    expect(roleAccessOf(NOT_A_ROLE)).toBeUndefined();
    const response = await post(INITIALIZE, { ...sign(INITIALIZE, { role: NOT_A_ROLE }) });
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: 'unknown_role' });
  });

  it('refuses a body over the limit with 413', async () => {
    const big = 'x'.repeat(BODY_LIMIT_BYTES + 1);
    expect((await post(big, { ...sign(big) })).status).toBe(413);
  });

  afterEach(() => {
    // initialize lists the tools without running one, and every other case stops before the server exists
    expect(databaseUsed).toBe(false);
  });
});
