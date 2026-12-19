import { createReadStream, statSync } from 'node:fs';
import {
  createServer,
  request as forward,
  type IncomingHttpHeaders,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from 'node:http';
import { request as forwardSecure } from 'node:https';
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
  if (pathname === '/capstone' || pathname.startsWith('/capstone/')) {return { file: join(dir, 'capstone', 'index.html') };}
  if (pathname === '/registry.json') {return { file: join(dir, 'registry.json'), cacheControl: REGISTRY };}
  let file: string;
  try {
    file = normalize(join(dir, decodeURIComponent(pathname)));
  } catch {
    return undefined;
  }
  return file.startsWith(dir + sep) ? { file, cacheControl: IMMUTABLE } : undefined;
}

/** A path prefix forwarded to another server, standing in for the environment's gateway (spec 011 research R6). */
export interface CdnRoute {
  prefix: string;
  target: URL;
}

/** Parses repeatable `--route <prefix>=<url>` values; the longest prefix comes first. */
export function parseRoutes(values: readonly string[]): CdnRoute[] {
  const routes: CdnRoute[] = [];
  for (const value of values) {
    const fail = (problem: string): never => {
      throw new Error(`serve-cdn: --route ${value}: ${problem}`);
    };
    const separator = value.indexOf('=');
    if (separator < 0) {fail('expected <prefix>=<url>');}
    const prefix = value.slice(0, separator);
    if (!prefix.startsWith('/')) {fail('the prefix must start with /');}
    if (prefix === '/capstone' || prefix.startsWith('/capstone/')) {fail('the prefix must not be /capstone or under it');}
    if (routes.some((route) => route.prefix === prefix)) {fail('the prefix is already routed');}
    let target: URL;
    try {
      target = new URL(value.slice(separator + 1));
    } catch {
      return fail('the target must be an http(s) URL');
    }
    if (target.protocol !== 'http:' && target.protocol !== 'https:') {fail('the target must be an http(s) URL');}
    routes.push({ prefix, target });
  }
  return routes.sort((a, b) => b.prefix.length - a.prefix.length);
}

// Headers that describe one connection, not the message, so a proxy must not pass them on (RFC 9110 section 7.6.1)
const HOP_BY_HOP = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'proxy-connection',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
]);
// Above the platform app's model timeout (MODEL_TIMEOUT_MS, 120 s), so the app answers first (critique R2-C15)
const ROUTE_TIMEOUT_MS = 150_000;

function endToEnd(headers: IncomingHttpHeaders): IncomingHttpHeaders {
  return Object.fromEntries(Object.entries(headers).filter(([name]) => !HOP_BY_HOP.has(name)));
}

function badGateway(response: ServerResponse): void {
  if (response.headersSent) {
    response.destroy();
    return;
  }
  response.writeHead(502, { 'content-type': 'application/json; charset=utf-8' }).end('{"error":"bad_gateway"}');
}

function forwardTo(route: CdnRoute, rest: string, search: string, request: IncomingMessage, response: ServerResponse): void {
  // Set on a copy, never resolved against the target: a rest like //other-host/x must not change the host
  const url = new URL(route.target);
  url.pathname = `${route.target.pathname.replace(/\/$/, '')}${rest}`;
  url.search = search;
  const options = { method: request.method, headers: { ...endToEnd(request.headers), host: url.host }, timeout: ROUTE_TIMEOUT_MS };
  const onAnswer = (answer: IncomingMessage) => {
    response.writeHead(answer.statusCode ?? 502, endToEnd(answer.headers));
    answer.pipe(response);
  };
  // node:http throws on an https: URL, and nothing would catch it, so each protocol gets its own client
  const upstream = url.protocol === 'https:' ? forwardSecure(url, options, onAnswer) : forward(url, options, onAnswer);
  upstream.on('timeout', () => upstream.destroy(new Error('timed out')));
  upstream.on('error', () => badGateway(response));
  request.pipe(upstream);
}

function routeFor(routes: readonly CdnRoute[], pathname: string): CdnRoute | undefined {
  return routes.find((route) => pathname === route.prefix || pathname.startsWith(`${route.prefix}/`));
}

/** A static CDN for `dir`: routed prefixes first, then the host page for every /capstone path, CORS on all files. */
export function createCdnServer(dir: string, routes: readonly CdnRoute[] = []): Server {
  const root = normalize(dir);
  return createServer((request, response) => {
    const { pathname, search } = new URL(request.url ?? '/', 'http://cdn');
    const route = routeFor(routes, pathname);
    if (route) {
      forwardTo(route, pathname.slice(route.prefix.length) || '/', search, request, response);
      return;
    }
    const target = targetFor(root, pathname);
    response.setHeader('access-control-allow-origin', '*');
    if (target === undefined || !isFile(target.file)) {
      response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('not found');
      return;
    }
    response.setHeader('content-type', TYPES[extname(target.file)] ?? 'application/octet-stream');
    if (target.cacheControl !== undefined) {response.setHeader('cache-control', target.cacheControl);}
    createReadStream(target.file).pipe(response);
  });
}
