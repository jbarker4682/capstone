import type { Server } from 'node:http';
import { connect } from 'node:net';
import { Writable } from 'node:stream';
import { setTimeout as delay } from 'node:timers/promises';
import { createLogger } from 'platform-shared-logging';
import { DatabaseQueryError } from 'platform-shared-postgres';
import { createAppServer, DEFAULT_ROUTES, shutdown, type Routes } from '../server.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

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

  async function start(routes: Routes = DEFAULT_ROUTES): Promise<void> {
    const log = captured();
    lines = log.lines;
    server = createAppServer({ logger: createLogger({ name: 'test', level: 'debug', stream: log.stream }), routes });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (address === null || typeof address === 'string') {throw new Error('expected a TCP address');}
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

  it('answers an unknown path with 404', async () => {
    await start();
    expect((await fetch(`${base}/missing`)).status).toBe(404);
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
    await start({
      '/partial': (_request, response) => {
        response.writeHead(200);
        response.write('part');
        throw new Error('boom');
      },
    });
    await expect(fetch(`${base}/partial`).then((response) => response.text())).rejects.toThrow();
  });

  it('logs a failed data command by its failure fields only, never its message (FR-020)', async () => {
    const value = 'Lunch with Ada';
    const error = new DatabaseQueryError(`invalid input syntax: "${value}"`, 'postgres://app@db:5432/demo', { code: '22P02', constraint: 'expenses_amount_check' });
    await start({
      '/failing': () => {
        throw error;
      },
    });

    expect((await fetch(`${base}/failing`)).status).toBe(500);
    expect(lines()).toContainEqual(
      expect.objectContaining({ message: 'request failed', errorName: error.name, errorCode: error.code, constraintName: error.constraint }),
    );
    expect(JSON.stringify(lines())).not.toContain(value);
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

  it('finishes an in-flight request when shutting down, then exits 0', async () => {
    await start({
      '/slow': async (_request, response) => {
        await delay(100);
        response.end('done');
      },
    });
    const pending = fetch(`${base}/slow`);
    await delay(20);
    const code = shutdown(server, 5_000);
    const response = await pending;
    expect(await response.text()).toBe('done');
    expect(await code).toBe(0);
  });

  it('exits 1 when in-flight work outlasts the shutdown timeout', async () => {
    await start({ '/hang': () => new Promise<void>(() => {}) });
    const pending = fetch(`${base}/hang`).catch(() => undefined);
    await delay(20);
    expect(await shutdown(server, 50)).toBe(1);
    await pending;
  });
});
