import type { Server } from 'node:http';
import { connect } from 'node:net';
import { Writable } from 'node:stream';
import { setTimeout as delay } from 'node:timers/promises';
import { RequestContextError } from 'platform-shared-iam-data';
import { createLogger } from 'platform-shared-logging';
import { DatabaseQueryError } from 'platform-shared-postgres';
import { captureSpans, type SpanCapture } from 'tools-observability';
import { ownerFromSetting } from '../api/owner.ts';
import type { Route } from '../api/router.ts';
import { createAppServer, DEFAULT_ROUTES, shutdown } from '../server.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
// W3C trace context ids
const TRACE_ID = /^[0-9a-f]{32}$/;
const SPAN_ID = /^[0-9a-f]{16}$/;

function captured(): { stream: Writable; lines: () => Record<string, unknown>[] } {
  const chunks: string[] = [];
  const stream = new Writable({
    write(chunk, _encoding, done) {
      chunks.push(String(chunk));
      done();
    },
  });
  const lines = () =>
    chunks
      .join('')
      .split('\n')
      .filter((line) => line !== '')
      .map((line): Record<string, unknown> => JSON.parse(line));
  return { stream, lines };
}

describe('app server', () => {
  let server: Server;
  let base: string;
  let lines: () => Record<string, unknown>[];

  async function start(routes: readonly Route[] = DEFAULT_ROUTES): Promise<void> {
    const log = captured();
    lines = log.lines;
    const logger = createLogger({ name: 'test', level: 'debug', stream: log.stream });
    server = createAppServer({ logger, ownerOf: ownerFromSetting('ada'), routes });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (address === null || typeof address === 'string') throw new Error('expected a TCP address');
    base = `http://127.0.0.1:${address.port}`;
  }

  afterEach(() => {
    server.closeAllConnections();
    server.close();
  });

  it('answers GET /health with 200 {"status":"ok"}', async () => {
    await start();
    const response = await fetch(`${base}/health`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 'ok' });
  });

  it('answers an unknown path with 404 not_found', async () => {
    await start();
    const response = await fetch(`${base}/missing`);
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'not_found' });
  });

  it('answers a known path with the wrong method with 405, naming the allowed methods', async () => {
    await start();
    const response = await fetch(`${base}/health`, { method: 'DELETE' });
    expect(response.status).toBe(405);
    expect(response.headers.get('allow')).toBe('GET');
    expect(await response.json()).toEqual({ error: 'invalid_input' });
  });

  it('gives a handler the path parameters, the owner and the trace ids, and sends no CORS headers', async () => {
    await start([
      {
        method: 'POST',
        path: '/turns/:id/refresh',
        handler: (_request, response, context) => {
          response.writeHead(200, { 'content-type': 'application/json' });
          response.end(JSON.stringify(context));
        },
      },
    ]);
    const response = await fetch(`${base}/turns/t%201/refresh`, { method: 'POST', headers: { origin: 'http://other' } });
    expect(await response.json()).toEqual({
      params: { id: 't 1' },
      ownerId: 'ada',
      ids: { traceId: expect.stringMatching(TRACE_ID), spanId: expect.stringMatching(SPAN_ID) },
    });
    expect(response.headers.get('access-control-allow-origin')).toBeNull();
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
