// Test shell: serves the host page at /capstone and the built sample app under two base paths
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join, normalize, resolve, sep } from 'node:path';

const port = Number(process.env['PORT'] ?? 4340);
const page = join(import.meta.dirname, 'index.html');
const bundle = resolve(import.meta.dirname, '../../../../dist/libs/design-system/fixtures/sample-app');
// Two bases load two independent module instances of the same bundle
const BASES = ['/mfe/a/', '/mfe/b/'];

async function respond(pathname: string): Promise<{ type: string; body: Buffer } | undefined> {
  if (pathname === '/capstone') return { type: 'text/html; charset=utf-8', body: await readFile(page) };
  const base = BASES.find((prefix) => pathname.startsWith(prefix));
  if (!base) return undefined;
  const file = normalize(join(bundle, pathname.slice(base.length)));
  if (!file.startsWith(bundle + sep) || !file.endsWith('.js')) return undefined;
  return { type: 'text/javascript', body: await readFile(file) };
}

createServer((req, res) => {
  const { pathname } = new URL(req.url ?? '/', 'http://localhost');
  // Playwright's readiness check polls `/`; 404 would never count as ready
  if (pathname === '/') {
    res.writeHead(302, { location: '/capstone' }).end();
    return;
  }
  respond(pathname)
    .then((found) => {
      if (found) res.writeHead(200, { 'content-type': found.type }).end(found.body);
      else res.writeHead(404).end('not found');
    })
    .catch(() => res.writeHead(404).end('not found'));
}).listen(port, '127.0.0.1');
