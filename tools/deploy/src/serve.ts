import { createReadStream, statSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
};

// Version folders never change; the registry is what moves, so it may only be cached briefly
const IMMUTABLE = 'public, max-age=31536000, immutable';
const REGISTRY = 'public, max-age=60';

function isFile(path: string): boolean {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

interface Target {
  file: string;
  cacheControl?: string;
}

/** Maps a request path to a file in `dir`; undefined for paths outside it. */
function targetFor(dir: string, pathname: string): Target | undefined {
  if (pathname === '/capstone' || pathname.startsWith('/capstone/')) return { file: join(dir, 'capstone', 'index.html') };
  if (pathname === '/registry.json') return { file: join(dir, 'registry.json'), cacheControl: REGISTRY };
  let file: string;
  try {
    file = normalize(join(dir, decodeURIComponent(pathname)));
  } catch {
    return undefined;
  }
  return file.startsWith(dir + sep) ? { file, cacheControl: IMMUTABLE } : undefined;
}

/** A static CDN for `dir`: the host page for every /capstone path, CORS on all files. */
export function createCdnServer(dir: string): Server {
  const root = normalize(dir);
  return createServer((request, response) => {
    const { pathname } = new URL(request.url ?? '/', 'http://cdn');
    const target = targetFor(root, pathname);
    response.setHeader('access-control-allow-origin', '*');
    if (target === undefined || !isFile(target.file)) {
      response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('not found');
      return;
    }
    response.setHeader('content-type', TYPES[extname(target.file)] ?? 'application/octet-stream');
    if (target.cacheControl !== undefined) response.setHeader('cache-control', target.cacheControl);
    createReadStream(target.file).pipe(response);
  });
}
