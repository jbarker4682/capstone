import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createCdnServer, parseRoutes } from '../serve.ts';

let dir: string;
let target: Server;
let cdn: Server;
let origin: string;
let targetOrigin: string;
let status = 200;

function portOf(server: Server): number {
  const address = server.address();
  if (typeof address === 'object' && address !== null) {return address.port;}
  throw new Error('server is not listening on a TCP port');
}

function listen(server: Server): Promise<void> {
  return new Promise((done) => server.listen(0, '127.0.0.1', done));
}

function close(server: Server): Promise<void> {
  server.closeAllConnections();
  return new Promise((done) => server.close(() => done()));
}

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'tools-deploy-routes-'));
  const files: [string, string][] = [
    ['capstone/index.html', '<!doctype html>'],
    ['sample/1.0.0/main.js', 'export {}'],
  ];
  for (const [path, content] of files) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), content);
  }
  // Echoes what it received, so each test can see exactly what was forwarded
  target = createServer((request, response) => {
    let body = '';
    request.on('data', (chunk: Buffer) => (body += chunk.toString()));
    request.on('end', () => {
      response.writeHead(status, { 'content-type': 'application/json', 'x-target': 'yes' });
      response.end(JSON.stringify({ method: request.method, url: request.url, headers: request.headers, body }));
    });
  });
  await listen(target);
  targetOrigin = `http://127.0.0.1:${portOf(target)}`;
  cdn = createCdnServer(dir, parseRoutes([`/api/chat=${targetOrigin}`, `/api/chat/admin=${targetOrigin}/admin`]));
  await listen(cdn);
  origin = `http://127.0.0.1:${portOf(cdn)}`;
});

afterEach(() => {
  status = 200;
});

afterAll(async () => {
  await close(cdn);
  await close(target);
  rmSync(dir, { recursive: true, force: true });
});

async function echo(path: string, init?: RequestInit): Promise<{ status: number; headers: Headers; seen: Record<string, unknown> }> {
  const response = await fetch(origin + path, init);
  const seen: unknown = await response.json();
  if (typeof seen !== 'object' || seen === null) {throw new Error('the target did not echo');}
  return { status: response.status, headers: response.headers, seen: { ...seen } };
}

describe('serve-cdn routes', () => {
  it('forwards a path under the prefix without the prefix, keeping the query', async () => {
    const { seen } = await echo('/api/chat/turns?limit=5');
    expect(seen).toMatchObject({ method: 'GET', url: '/turns?limit=5' });
  });

  it('forwards the prefix itself as the root path', async () => {
    expect((await echo('/api/chat')).seen).toMatchObject({ url: '/' });
  });

  it('uses the longest matching prefix, joined to the target path', async () => {
    expect((await echo('/api/chat/admin/users')).seen).toMatchObject({ url: '/admin/users' });
  });

  it('keeps the method, body, and request id, and names the target as Host', async () => {
    const { seen } = await echo('/api/chat/turns', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-request-id': 'req-1' },
      body: '{"prompt":"hi"}',
    });
    expect(seen).toMatchObject({ method: 'POST', body: '{"prompt":"hi"}' });
    expect(seen['headers']).toMatchObject({ 'x-request-id': 'req-1', host: new URL(targetOrigin).host });
  });

  it("passes the target's status and headers back", async () => {
    status = 404;
    const { status: answered, headers } = await echo('/api/chat/missing');
    expect(answered).toBe(404);
    expect(headers.get('x-target')).toBe('yes');
  });

  it('never leaves the target host, whatever the path', async () => {
    expect((await echo('/api/chat//example.com/x')).seen).toMatchObject({ url: '//example.com/x' });
  });

  it('does not route a path that only starts with the same letters', async () => {
    expect((await fetch(`${origin}/api/chatter`)).status).toBe(404);
  });

  it('answers 502 when the target cannot be reached', async () => {
    const closed = createServer();
    await listen(closed);
    const port = portOf(closed);
    await close(closed);
    const offline = createCdnServer(dir, parseRoutes([`/api/chat=http://127.0.0.1:${port}`]));
    await listen(offline);
    const response = await fetch(`http://127.0.0.1:${portOf(offline)}/api/chat/turns`);
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: 'bad_gateway' });
    await close(offline);
  });

  it('answers 502 for an unreachable https target and keeps serving', async () => {
    const closed = createServer();
    await listen(closed);
    const port = portOf(closed);
    await close(closed);
    const secure = createCdnServer(dir, parseRoutes([`/api/chat=https://127.0.0.1:${port}`]));
    await listen(secure);
    const secureOrigin = `http://127.0.0.1:${portOf(secure)}`;
    const response = await fetch(`${secureOrigin}/api/chat/turns`);
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: 'bad_gateway' });
    expect((await fetch(`${secureOrigin}/sample/1.0.0/main.js`)).status).toBe(200);
    await close(secure);
  });

  it('still serves files and the host page next to routes', async () => {
    expect((await fetch(`${origin}/sample/1.0.0/main.js`)).status).toBe(200);
    expect(await (await fetch(`${origin}/capstone/chat`)).text()).toBe('<!doctype html>');
  });
});

describe('parseRoutes', () => {
  it('sorts the longest prefix first', () => {
    expect(parseRoutes(['/a=http://x', '/a/b=http://y']).map((route) => route.prefix)).toEqual(['/a/b', '/a']);
  });

  it.each([
    ['/api', 'expected <prefix>=<url>'],
    ['api=http://x', 'the prefix must start with /'],
    ['/capstone=http://x', 'the prefix must not be /capstone or under it'],
    ['/capstone/api=http://x', 'the prefix must not be /capstone or under it'],
    ['/api=not a url', 'the target must be an http(s) URL'],
    ['/api=ftp://x', 'the target must be an http(s) URL'],
  ])('rejects %s', (value, problem) => {
    expect(() => parseRoutes([value])).toThrow(`serve-cdn: --route ${value}: ${problem}`);
  });

  it('rejects a repeated prefix', () => {
    expect(() => parseRoutes(['/api=http://x', '/api=http://y'])).toThrow(
      'serve-cdn: --route /api=http://y: the prefix is already routed',
    );
  });
});
