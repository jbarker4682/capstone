import { createHash } from 'node:crypto';
import { MAX_TRACE_SPANS, tracePayload } from 'runtime-agnostic-shared-telemetry-contracts';
import { startSpan } from '../start-span.ts';
import { traceRelay } from '../trace-relay.ts';

interface Sent {
  url: string;
  init: RequestInit;
}

// One relay per URL lives for the module's lifetime, so each test uses its own URL
let next = 0;
const freshUrl = (): string => `https://example.test/api/chat/traces/${(next += 1)}`;

function stubFetch(reply: () => Promise<Response>): Sent[] {
  const sent: Sent[] = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    sent.push({ url, init });

    return reply();
  });

  return sent;
}

const bodyOf = (sent: Sent): string => (typeof sent.init.body === 'string' ? sent.init.body : '');

describe('traceRelay', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('gives one relay per URL', () => {
    const url = freshUrl();
    expect(traceRelay(url)).toBe(traceRelay(url));
  });

  it('sends at most MAX_TRACE_SPANS spans per request, each body one the relay accepts', async () => {
    const sent = stubFetch(async () => new Response(null, { status: 202 }));
    const url = freshUrl();
    const relay = traceRelay(url);

    for (let i = 0; i <= MAX_TRACE_SPANS; i += 1) {
      relay.send(startSpan('chat.turn.submit', {}).end());
    }

    await relay.flush();
    expect(sent.map((request) => tracePayload.parse(JSON.parse(bodyOf(request))).spans.length)).toEqual([MAX_TRACE_SPANS, 1]);
    expect(sent.every((request) => request.url === url && request.init.method === 'POST' && request.init.keepalive === true)).toBe(true);
  });

  it('sends the SHA-256 of the exact body it sends', async () => {
    const sent = stubFetch(async () => new Response(null, { status: 202 }));
    const relay = traceRelay(freshUrl());
    relay.send(startSpan('chat.turn.submit', {}).end());
    await relay.flush();
    const [request] = sent;

    if (request === undefined) {
      throw new Error('nothing was sent');
    }

    expect(new Headers(request.init.headers).get('x-amz-content-sha256')).toBe(createHash('sha256').update(bodyOf(request)).digest('hex'));
  });

  it('drops a failed or refused send without rejecting', async () => {
    stubFetch(async () => {
      throw new TypeError('network down');
    });
    const relay = traceRelay(freshUrl());
    relay.send(startSpan('chat.turn.submit', {}).end());
    await expect(relay.flush()).resolves.toBeUndefined();
  });

  it('sends the buffer when the page is hidden', async () => {
    const sent = stubFetch(async () => new Response(null, { status: 429 }));
    const relay = traceRelay(freshUrl());
    relay.send(startSpan('chat.turn.submit', {}).end());
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    vi.restoreAllMocks();
  });
});
