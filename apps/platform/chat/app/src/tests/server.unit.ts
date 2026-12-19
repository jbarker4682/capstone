import type { IncomingMessage, Server } from 'node:http';
import { connect } from 'node:net';
import { Writable } from 'node:stream';
import { setTimeout as delay } from 'node:timers/promises';
import { RequestContextError } from 'platform-shared-iam-data';
import { createLogger } from 'platform-shared-logging';
import { DatabaseQueryError } from 'platform-shared-postgres';
import { meResponse } from 'runtime-agnostic-chat-contracts';
import { captureSpans, type SpanCapture } from 'tools-observability';
import { generate } from 'tools-test-isolated/generate';
import { generated, SEEDS } from '../../tests/support/generated-data.ts';
import type { PublicHandler, PublicRoute, Route } from '../api/router.ts';
import { REFUSAL_STATUS, type AuthStrategy, type Caller, type Refusal, type RefusalError, type Resolution } from '../auth/auth-strategy.ts';
import { createAppServer, DEFAULT_ROUTES, PRIVATE_CACHE_CONTROL, shutdown } from '../server.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
// W3C trace context ids
const TRACE_ID = /^[0-9a-f]{32}$/;
const SPAN_ID = /^[0-9a-f]{16}$/;

// A generated caller: the server works for anyone the sign-in option resolves, never for one named person
const callerOf = (seed: number): Caller => meResponse.parse(generate(meResponse, { seed }));
const CALLER = callerOf(SEEDS[0] ?? 1);

function captured(): { stream: Writable; lines: () => Record<string, unknown>[]; text: () => string } {
  const chunks: string[] = [];
  const stream = new Writable({
    write(chunk, _encoding, done) {
      chunks.push(String(chunk));
      done();
    },
  });
  const text = () => chunks.join('');
  const lines = () =>
    text()
      .split('\n')
      .filter((line) => line !== '')
      .map((line): Record<string, unknown> => JSON.parse(line));
  return { stream, lines, text };
}

/** A stub sign-in check that answers `resolution` and counts its calls. */
function stubAuth(resolution: Resolution): { resolve: AuthStrategy['resolve']; calls: IncomingMessage[] } {
  const calls: IncomingMessage[] = [];
  return {
    calls,
    resolve: (request) => {
      calls.push(request);
      return Promise.resolve(resolution);
    },
  };
}

// Echoes whatever context it gets, so a test sees what a public or a protected handler is given
const echo: PublicHandler = (_request, response, context) => {
  response.writeHead(200, { 'content-type': 'application/json' });
  response.end(JSON.stringify(context));
};

describe('app server', () => {
  let server: Server;
  let base: string;
  let lines: () => Record<string, unknown>[];
  let text: () => string;
  let auth: ReturnType<typeof stubAuth>;

  // Protected routes and public ones apart, so each literal route is typed by its own kind
  async function start(routes: readonly Route[] = [], resolution: Resolution = { ok: true, caller: CALLER }, publicRoutes: readonly PublicRoute[] = DEFAULT_ROUTES): Promise<void> {
    const log = captured();
    lines = log.lines;
    text = log.text;
    auth = stubAuth(resolution);
    const logger = createLogger({ name: 'test', level: 'debug', stream: log.stream });
    server = createAppServer({ logger, resolveCaller: auth.resolve, routes: [...publicRoutes, ...routes] });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (address === null || typeof address === 'string') {throw new Error('expected a TCP address');}
    base = `http://127.0.0.1:${address.port}`;
  }

  afterEach(() => {
    server.closeAllConnections();
    server.close();
  });

  it('answers GET /health with 200 {"status":"ok"} without asking who is calling', async () => {
    await start();
    const response = await fetch(`${base}/health`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 'ok' });
    expect(auth.calls).toEqual([]);
  });

  it('runs a public route with its parameters and trace ids, and no caller', async () => {
    await start([], { ok: false, refusal: { error: 'unauthorized', reason: 'no_session' } }, [{ method: 'POST', path: '/open/:id', public: true, handler: echo }]);
    const response = await fetch(`${base}/open/o%201`, { method: 'POST' });
    expect(await response.json()).toEqual({ params: { id: 'o 1' }, ids: { traceId: expect.stringMatching(TRACE_ID), spanId: expect.stringMatching(SPAN_ID) } });
    expect(auth.calls).toEqual([]);
  });

  it('answers an unknown path with 404 not_found once a caller is resolved', async () => {
    await start();
    const response = await fetch(`${base}/missing`);
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'not_found' });
    expect(auth.calls).toHaveLength(1);
  });

  it('answers a known path with the wrong method with 405, naming the allowed methods, once a caller is resolved', async () => {
    await start();
    const response = await fetch(`${base}/health`, { method: 'DELETE' });
    expect(response.status).toBe(405);
    expect(response.headers.get('allow')).toBe('GET');
    expect(await response.json()).toEqual({ error: 'invalid_input' });
  });

  describe.each(SEEDS)('a resolved caller (seed %i)', (seed) => {
    it("gives the handler the path parameters, the caller and the trace ids, marks the response private, no-store, and sends no CORS headers", async () => {
      const caller = callerOf(seed);
      await start([{ method: 'POST', path: '/turns/:id/refresh', handler: echo }], { ok: true, caller });
      const response = await fetch(`${base}/turns/t%201/refresh`, { method: 'POST', headers: { origin: 'http://other' } });
      expect(await response.json()).toEqual({ params: { id: 't 1' }, caller, ids: { traceId: expect.stringMatching(TRACE_ID), spanId: expect.stringMatching(SPAN_ID) } });
      expect(response.headers.get('cache-control')).toBe(PRIVATE_CACHE_CONTROL);
      expect(response.headers.get('access-control-allow-origin')).toBeNull();
    });
  });

  // Deny by default: a refused request reaches no handler, whatever it asks for
  describe.each(Object.keys(REFUSAL_STATUS))('a %s refusal', (kind) => {
    const error = Object.keys(REFUSAL_STATUS).find((key): key is RefusalError => key === kind);
    if (error === undefined) {throw new Error('not a refusal kind');}
    const { random, fresh } = generated(SEEDS[0] ?? 1);
    const refusal: Refusal = { error, reason: fresh(), login: `${random.word(3, 8)}.${random.word(3, 8)}` };
    let handled: number;

    const protectedRoute = (): Route => ({
      method: 'GET',
      path: '/data/:id',
      handler: (_request, response) => {
        handled += 1;
        response.end();
      },
    });

    beforeEach(() => {
      handled = 0;
    });

    it.each([
      ['a protected route', '/data/d1', 'GET', 'GET /data/:id'],
      ['an unknown path', '/missing', 'GET', 'GET'],
      ['a wrong method', '/data/d1', 'DELETE', 'DELETE'],
    ])('answers %s with its status and code, no-store, and runs nothing', async (_case, path, method, route) => {
      await start([protectedRoute()], { ok: false, refusal });
      const response = await fetch(`${base}${path}`, { method });

      expect(response.status).toBe(REFUSAL_STATUS[error]);
      expect(await response.json()).toEqual({ error });
      expect(response.headers.get('cache-control')).toBe('no-store');
      expect(handled).toBe(0);
      expect(lines()).toContainEqual(
        expect.objectContaining({ message: 'auth refused', level: 'warn', traceId: expect.stringMatching(TRACE_ID), route, status: REFUSAL_STATUS[error], reason: refusal.reason, login: refusal.login }),
      );
    });

    it("never logs the request's cookie or authorization header", async () => {
      const secrets = { cookie: `session=${fresh()}${fresh()}`, authorization: `Bearer ${fresh()}${fresh()}` };
      await start([protectedRoute()], { ok: false, refusal });
      await (await fetch(`${base}/data/d1`, { headers: secrets })).text();

      expect(text()).not.toContain(secrets.cookie);
      expect(text()).not.toContain(secrets.authorization);
    });
  });

  it('never logs the cookie or authorization header of a request it serves', async () => {
    const secrets = { cookie: 'session=a1b2c3d4e5f6', authorization: 'Bearer f6e5d4c3b2a1' };
    await start([{ method: 'GET', path: '/data', handler: echo }]);
    await (await fetch(`${base}/data`, { headers: secrets })).text();

    expect(text()).not.toContain('a1b2c3d4e5f6');
    expect(text()).not.toContain('f6e5d4c3b2a1');
  });

  // FR-020: a data error no route handled is logged with the request's trace and its failure fields, never its message
  describe('a failed data command', () => {
    const VALUE = 'Lunch with Ada';

    async function failWith(error: Error): Promise<{ status: number; traceId: string | undefined }> {
      let traceId: string | undefined;
      await start([
        {
          method: 'GET',
          path: '/failing',
          handler: (_request, _response, context) => {
            traceId = context.ids.traceId;
            throw error;
          },
        },
      ]);
      const response = await fetch(`${base}/failing`);
      await response.text();
      return { status: response.status, traceId };
    }

    it('logs a failed query with its trace, code and constraint, and answers 500', async () => {
      const error = new DatabaseQueryError(`invalid input syntax for type uuid: "${VALUE}"`, 'postgres://app@db:5432/demo', { code: '22P02' });

      const { status, traceId } = await failWith(error);

      expect(status).toBe(500);
      expect(lines()).toContainEqual(
        expect.objectContaining({ message: 'request failed', traceId, errorName: error.name, errorCode: error.code, constraintName: null }),
      );
      expect(JSON.stringify(lines())).not.toContain(VALUE);
    });

    it('logs a request context error by its class', async () => {
      const { traceId } = await failWith(new RequestContextError('userId', 'names no current user'));

      expect(lines()).toContainEqual(expect.objectContaining({ message: 'request failed', traceId, errorName: 'RequestContextError', errorCode: null }));
    });
  });

  it('answers an error thrown by a handler with 500 internal and no detail', async () => {
    await start([
      {
        method: 'GET',
        path: '/broken',
        handler: () => {
          throw new Error('secret detail');
        },
      },
    ]);
    const response = await fetch(`${base}/broken`);
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: 'internal' });
  });

  it('answers an error thrown by the sign-in check with 500 internal', async () => {
    const log = captured();
    lines = log.lines;
    text = log.text;
    server = createAppServer({
      logger: createLogger({ name: 'test', level: 'debug', stream: log.stream }),
      resolveCaller: () => Promise.reject(new TypeError('a bug')),
      routes: [{ method: 'GET', path: '/data', handler: echo }],
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (address === null || typeof address === 'string') {throw new Error('expected a TCP address');}
    const response = await fetch(`http://127.0.0.1:${address.port}/data`);
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: 'internal' });
  });

  it('answers a malformed request target with 400 and keeps serving', async () => {
    await start();
    // fetch normalizes the target, so the raw request goes over a socket
    const { hostname, port } = new URL(base);
    const raw = await new Promise<string>((resolve, reject) => {
      const socket = connect(Number(port), hostname, () => socket.end('GET // HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n'));
      let data = '';
      socket.on('data', (chunk) => (data += String(chunk)));
      socket.on('end', () => resolve(data));
      socket.on('error', reject);
    });
    expect(raw).toMatch(/^HTTP\/1\.1 400 /);
    expect((await fetch(`${base}/health`)).status).toBe(200);
  });

  it('ends a response that fails after it started', async () => {
    await start([
      {
        method: 'GET',
        path: '/partial',
        handler: (_request, response) => {
          response.writeHead(200);
          response.write('part');
          throw new Error('boom');
        },
      },
    ]);
    await expect(fetch(`${base}/partial`).then((response) => response.text())).rejects.toThrow();
  });

  it('echoes x-request-id and logs the request with it', async () => {
    await start();
    const response = await fetch(`${base}/health`, { headers: { 'x-request-id': 'abc' } });
    expect(response.headers.get('x-request-id')).toBe('abc');
    expect(lines()).toContainEqual(expect.objectContaining({ message: 'request', requestId: 'abc', status: 200 }));
  });

  it('gives a request without x-request-id a new UUID', async () => {
    await start();
    const response = await fetch(`${base}/health`);
    const id = response.headers.get('x-request-id');
    expect(id).toMatch(UUID);
    expect(lines()).toContainEqual(expect.objectContaining({ requestId: id }));
  });

  describe('trace context (spec 013 FR-017)', () => {
    let spans: SpanCapture;

    beforeEach(() => {
      spans = captureSpans();
    });

    afterEach(async () => {
      await spans.stop();
    });

    it('continues an incoming traceparent and echoes it with the server span id', async () => {
      await start();
      const response = await fetch(`${base}/health`, {
        headers: { traceparent: '00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01' },
      });
      await response.text();

      const [span] = spans.spans();
      expect(span?.name).toBe('GET /health');
      expect(span?.spanContext().traceId).toBe('0af7651916cd43dd8448eb211c80319c');
      expect(span?.parentSpanContext?.spanId).toBe('b7ad6b7169203331');
      expect(response.headers.get('traceparent')).toBe(`00-0af7651916cd43dd8448eb211c80319c-${span?.spanContext().spanId}-01`);
      expect(span?.attributes).toEqual({ 'http.request.method': 'GET', 'url.path': '/health', 'http.response.status_code': 200 });
    });

    it('starts a new trace without one, named by the method alone when no route matched', async () => {
      await start();
      const response = await fetch(`${base}/missing`);
      await response.text();

      const [span] = spans.spans();
      expect(span?.name).toBe('GET');
      expect(span?.parentSpanContext).toBeUndefined();
      expect(response.headers.get('traceparent')).toBe(`00-${span?.spanContext().traceId}-${span?.spanContext().spanId}-01`);
    });

    it('logs the request line with the span ids', async () => {
      await start();
      await (await fetch(`${base}/health`)).text();

      const [span] = spans.spans();
      expect(lines()).toContainEqual(
        expect.objectContaining({ message: 'request', traceId: span?.spanContext().traceId, spanId: span?.spanContext().spanId }),
      );
    });

    it('marks a 5xx response failed with its status', async () => {
      await start([{ method: 'GET', path: '/broken', handler: () => Promise.reject(new Error('boom')) }]);
      await (await fetch(`${base}/broken`)).text();

      expect(spans.spans()[0]?.attributes['error.type']).toBe('500');
    });
  });

  it('sends no traceparent when no tracer provider is registered', async () => {
    await start();
    const response = await fetch(`${base}/health`);

    expect(response.headers.get('traceparent')).toBeNull();
  });

  it('finishes an in-flight request when shutting down, then exits 0', async () => {
    await start([
      {
        method: 'GET',
        path: '/slow',
        handler: async (_request, response) => {
          await delay(100);
          response.end('done');
        },
      },
    ]);
    const pending = fetch(`${base}/slow`);
    await delay(20);
    const code = shutdown(server, 5_000);
    const response = await pending;
    expect(await response.text()).toBe('done');
    expect(await code).toBe(0);
  });

  it('exits 1 when in-flight work outlasts the shutdown timeout', async () => {
    await start([{ method: 'GET', path: '/hang', handler: () => new Promise<void>(() => {}) }]);
    const pending = fetch(`${base}/hang`).catch(() => undefined);
    await delay(20);
    expect(await shutdown(server, 50)).toBe(1);
    await pending;
  });
});
