import type { Server } from 'node:http';
import { createLogger } from 'platform-shared-logging';
import type { RelayedSpanInput } from 'platform-shared-telemetry';
import { BROWSER_SPAN_ATTRIBUTES } from 'runtime-agnostic-shared-telemetry-contracts';
import { captureLogLines } from 'tools-observability';
import { BODY_LIMIT_BYTES } from '../body.ts';
import { tracesRoute } from '../traces.ts';
import { createAppServer } from '../../server.ts';

const span = {
  traceId: '0af7651916cd43dd8448eb211c80319c',
  spanId: 'b7ad6b7169203331',
  parentSpanId: '00f067aa0ba902b7',
  name: 'load page',
  startTimeUnixNano: '1762800000123456789',
  endTimeUnixNano: '1762800001000000000',
  attributes: { 'session.id': 's-1', 'capstone.source': 'trusted', 'capstone.tenant': 'x' },
};

let server: Server;
let base: string;
let relayed: (readonly RelayedSpanInput[])[];

beforeEach(async () => {
  relayed = [];
  const route = tracesRoute({ relay: async (spans) => void relayed.push(spans) });
  const logger = createLogger({ name: 'test', level: 'error', stream: captureLogLines().stream });
  // Public: the relay runs before anyone signs in, so the sign-in check is never asked
  server = createAppServer({ logger, resolveCaller: () => Promise.reject(new Error('a public route needs no caller')), routes: [route] });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (address === null || typeof address === 'string') {throw new Error('expected a TCP address');}
  base = `http://127.0.0.1:${address.port}`;
});

afterEach(() => {
  server.closeAllConnections();
  server.close();
});

function post(body: string): Promise<Response> {
  return fetch(`${base}/traces`, { method: 'POST', headers: { 'content-type': 'application/json' }, body });
}

const send = (spans: unknown[]) => post(JSON.stringify({ spans }));

describe('POST /traces', () => {
  it('relays the spans and answers 202 with their count', async () => {
    const response = await send([span, { ...span, spanId: 'c7ad6b7169203331' }]);

    expect(response.status).toBe(202);
    expect(await response.json()).toEqual({ status: 'accepted', relayed: 2 });
    expect(relayed[0]?.[0]).toEqual({
      traceId: span.traceId,
      spanId: span.spanId,
      parentSpanId: span.parentSpanId,
      name: 'load page',
      startTimeUnixNano: 1_762_800_000_123_456_789n,
      endTimeUnixNano: 1_762_800_001_000_000_000n,
      attributes: { 'session.id': 's-1', 'capstone.source': 'browser-untrusted' },
    });
  });

  it('relays every allowlisted attribute and drops any other key', async () => {
    const allowed = Object.fromEntries(BROWSER_SPAN_ATTRIBUTES.map((key) => [key, 'v']));

    expect((await send([{ ...span, attributes: { ...allowed, 'user.prompt': 'free text', 'page.route': '/x' } }])).status).toBe(202);
    expect(relayed[0]?.[0]?.attributes).toEqual({ ...allowed, 'capstone.source': 'browser-untrusted' });
  });

  it('stamps capstone.source on a span sent without attributes', async () => {
    const { attributes: _ignored, ...bare } = span;

    expect((await send([bare])).status).toBe(202);
    expect(relayed[0]?.[0]?.attributes).toEqual({ 'capstone.source': 'browser-untrusted' });
  });

  it.each([
    ['bad JSON', () => post('{"spans":')],
    ['a bad trace id', () => send([{ ...span, traceId: 'XYZ' }])],
    ['a bad span id', () => send([{ ...span, spanId: '123' }])],
    ['an end before the start', () => send([{ ...span, endTimeUnixNano: '1762800000000000000' }])],
    ['51 spans', () => send(Array.from({ length: 51 }, () => span))],
    ['no spans', () => send([])],
    ['a time sent as a JSON number', () => post(`{"spans":[${JSON.stringify(span).replace('"1762800000123456789"', '1762800000000000000')}]}`)],
    ['65 attributes', () => send([{ ...span, attributes: Object.fromEntries(Array.from({ length: 65 }, (_, i) => [`k${i}`, i])) }])],
    ['an attribute value over 512 characters', () => send([{ ...span, attributes: { long: 'x'.repeat(513) } }])],
  ])('answers 400 invalid_trace_payload for %s and relays nothing', async (_case, request) => {
    const response = await request();

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'invalid_trace_payload' });
    expect(relayed).toEqual([]);
  });

  it('answers 413 payload_too_large over 64 KiB', async () => {
    const response = await post(JSON.stringify({ spans: [span], padding: 'x'.repeat(BODY_LIMIT_BYTES) }));

    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({ error: 'payload_too_large' });
  });
});
