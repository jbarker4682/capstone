import { randomBytes } from 'node:crypto';
import { createReplayCache, InternalContextError, verifyInternalContext } from 'platform-shared-iam-data';
import { createMcpDataTools, signingFetch } from '../data-tools.ts';

const SECRET = randomBytes(32);
const USER = '00000000-0000-4000-8000-000000000100';
// Only the signature matters here, so the role is a generated word that fits the role key rule, not a role row
const ROLE = `role_${randomBytes(4).toString('hex')}`;
const TRACEPARENT = '00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01';
const BODY = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' });

/** A fetch that keeps the request instead of sending it. */
function capture() {
  const sent: { url: URL; headers: Headers; method: string; body: string }[] = [];
  const send = async (input: string | URL, init?: RequestInit): Promise<Response> => {
    sent.push({ url: new URL(input), headers: new Headers(init?.headers), method: init?.method ?? 'GET', body: typeof init?.body === 'string' ? init.body : '' });
    return new Response('{}');
  };
  return { sent, send };
}

const headersOf = (headers: Headers) => Object.fromEntries(headers.entries());

describe('signingFetch', () => {
  it('signs each request so the service verifies the user, role and trace it was signed for', async () => {
    const { sent, send } = capture();
    await signingFetch({ secret: SECRET, userId: USER, role: ROLE, traceparent: TRACEPARENT, fetch: send })('http://mcp.internal/mcp', { method: 'POST', body: BODY });
    const [request] = sent;
    if (request === undefined) {throw new Error('nothing was sent');}
    expect(request.headers.get('traceparent')).toBe(TRACEPARENT);
    const verified = verifyInternalContext(headersOf(request.headers), { method: 'POST', path: request.url.pathname, body: request.body }, { secrets: [SECRET], replayCache: createReplayCache() });
    expect(verified).toEqual({ userId: USER, role: ROLE, traceparent: TRACEPARENT });
  });

  it('signs the exact body, so a changed body is refused', async () => {
    const { sent, send } = capture();
    await signingFetch({ secret: SECRET, userId: USER, role: ROLE, traceparent: TRACEPARENT, fetch: send })('http://mcp.internal/mcp', { method: 'POST', body: BODY });
    const [request] = sent;
    if (request === undefined) {throw new Error('nothing was sent');}
    const verify = () => verifyInternalContext(headersOf(request.headers), { method: 'POST', path: '/mcp', body: `${BODY} ` }, { secrets: [SECRET], replayCache: createReplayCache() });
    expect(verify).toThrow(InternalContextError);
    expect(verify).toThrow(/request_mismatch/);
  });
});

describe('createMcpDataTools', () => {
  it('ends setup when the turn is aborted, and leaves no request to the data service open', async () => {
    const signals: AbortSignal[] = [];
    // A data service that never answers: each request ends only when its own signal does
    const stalled = (_input: string | URL, init?: RequestInit): Promise<Response> =>
      new Promise((_resolve, reject) => {
        const signal = init?.signal;
        if (signal === undefined || signal === null) {return;}
        signals.push(signal);
        signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      });
    const turn = new AbortController();
    const setup = createMcpDataTools('http://mcp.internal/mcp', { secret: SECRET, userId: USER, role: ROLE, traceparent: TRACEPARENT, fetch: stalled }, turn.signal);
    await vi.waitFor(() => expect(signals.length).toBeGreaterThan(0));
    turn.abort();
    await expect(setup).rejects.toThrow();
    await vi.waitFor(() => expect(signals.every((signal) => signal.aborted)).toBe(true));
  });
});
