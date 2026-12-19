import { randomBytes } from 'node:crypto';
import { expect, test, type APIRequestContext } from 'tools-test-e2e';
import { contextSecret } from './service-settings.ts';
import { LOCAL_USER_ID, LOCAL_USER_ROLE, MCP_PATH, signedHeaders } from './signed-request.ts';

// Spec 012 T034: the data service as the chat service calls it, over Streamable HTTP with JSON replies, on the tenant
// with-postgres and the migration job set up for this run (seeded with the local user's sample expenses)

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The value at `path` in a JSON reply, or undefined; the reply is the service's, read only as far as a test needs. */
function at(value: unknown, ...path: readonly (string | number)[]): unknown {
  let node = value;
  for (const key of path) {
    if (typeof key === 'number' && Array.isArray(node)) {node = node[key];}
    else if (typeof key === 'string' && isRecord(node)) {node = node[key];}
    else {return undefined;}
  }
  return node;
}

let requestId = 0;
const rpc = (method: string, params?: Record<string, unknown>) =>
  JSON.stringify({ jsonrpc: '2.0', id: (requestId += 1), method, ...(params && { params }) });

// Streamable HTTP asks a client to accept both a JSON reply and a stream
const post = (request: APIRequestContext, body: string, headers: Record<string, string> = {}) =>
  request.post(MCP_PATH, { data: body, headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...headers } });

const signed = (body: string) => signedHeaders(body, { secret: contextSecret(), userId: LOCAL_USER_ID, role: LOCAL_USER_ROLE });

/** One signed JSON-RPC call, answered 200: its HTTP response and its `result`. */
async function call(request: APIRequestContext, method: string, params?: Record<string, unknown>) {
  const body = rpc(method, params);
  const response = await post(request, body, signed(body));
  expect(response.status(), await response.text()).toBe(200);
  return { response, result: at(await response.json(), 'result') };
}

const INITIALIZE = { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'platform-data-mcp-e2e', version: '0.0.1' } };
const firstPage = { dataset: 'expenses', filters: [], sort: [], page: { size: 1, after: null } };
const countQuery = (filters: readonly unknown[] = []) => ({ ...firstPage, filters, measures: [{ column: 'amount', fn: 'count' }] });
const countOf = (result: unknown) => at(result, 'structuredContent', 'rows', 0, 'measures', 0, 'value');

test('refuses a call with no signed context, or one signed with another key, before any MCP handler', async ({ request }) => {
  const body = rpc('tools/list');
  const unsigned = await post(request, body);
  expect(unsigned.status()).toBe(401);
  expect(await unsigned.json()).toEqual({ error: 'missing_header' });

  const forged = await post(request, body, signedHeaders(body, { secret: randomBytes(32), userId: LOCAL_USER_ID, role: LOCAL_USER_ROLE }));
  expect(forged.status()).toBe(401);
  expect(await forged.json()).toEqual({ error: 'bad_signature' });
});

test('refuses the same signed request sent twice', async ({ request }) => {
  const body = rpc('tools/list');
  const headers = signed(body);
  expect((await post(request, body, headers)).status()).toBe(200);
  const again = await post(request, body, headers);
  expect(again.status()).toBe(403);
  expect(await again.json()).toEqual({ error: 'replayed' });
});

test('answers each signed call on its own: no session is opened, and none is needed', async ({ request }) => {
  const initialized = await call(request, 'initialize', INITIALIZE);
  expect(initialized.response.headers()['mcp-session-id']).toBeUndefined();
  // A second request with no session header, answered by a new server, as on a cold Lambda
  const listed = await call(request, 'tools/list');
  expect(listed.response.headers()['mcp-session-id']).toBeUndefined();
});

test('offers only the three read tools the contract lists', async ({ request }) => {
  const { result } = await call(request, 'tools/list');
  const tools = at(result, 'tools');
  expect(Array.isArray(tools) ? tools.map((tool: unknown) => at(tool, 'name')).sort() : tools).toEqual(['aggregate_dataset', 'describe_datasets', 'query_dataset']);
});

test("reads the signed user's expenses: a query's total and a count agree", async ({ request }) => {
  const rows = await call(request, 'tools/call', { name: 'query_dataset', arguments: firstPage });
  const totalRows = at(rows.result, 'structuredContent', 'totalRows');
  expect(typeof totalRows === 'number' && totalRows > 0).toBe(true);
  const counted = await call(request, 'tools/call', { name: 'aggregate_dataset', arguments: countQuery() });
  expect(countOf(counted.result)).toBe(totalRows);
});

test('treats SQL in a filter as a value to match: nothing matches, and nothing changes', async ({ request }) => {
  const before = countOf((await call(request, 'tools/call', { name: 'aggregate_dataset', arguments: countQuery() })).result);
  const injected = [{ column: 'description', op: 'contains', value: "'; DELETE FROM fin.expenses; --" }];
  const matched = await call(request, 'tools/call', { name: 'query_dataset', arguments: { ...firstPage, filters: injected } });
  expect(at(matched.result, 'isError')).toBeUndefined();
  expect(at(matched.result, 'structuredContent', 'totalRows')).toBe(0);
  const after = countOf((await call(request, 'tools/call', { name: 'aggregate_dataset', arguments: countQuery() })).result);
  expect(after).toBe(before);
});
