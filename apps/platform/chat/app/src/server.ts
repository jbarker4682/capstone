import { randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { finished } from 'node:stream/promises';
import { failureFields } from 'platform-shared-iam-data';
import { withRequestContext, type Logger } from 'platform-shared-logging';
import { inSpan } from 'platform-shared-tracing';
import { sendJson } from './api/body.ts';
import { matchRoute, type PublicHandler, type PublicRoute, type RequestContext, type Route, type RouteMatch } from './api/router.ts';
import { traceIds } from './api/trace-ids.ts';
import { REFUSAL_STATUS, type AuthStrategy } from './auth/auth-strategy.ts';

export interface AppServerOptions {
  logger: Logger;
  /** The one place a request gets its caller (FR-016): the sign-in option's check, which names no option here. */
  resolveCaller: AuthStrategy['resolve'];
  /** Protected routes, which need a caller, and the public allow-list's. */
  routes?: readonly (Route | PublicRoute)[];
  /** Runs after each request's span ends, to send it before a Lambda instance freezes (critique R2-C26). */
  flush?: () => Promise<void>;
}

export const REQUEST_ID_HEADER = 'x-request-id';

/** W3C trace context: continued from the request, and echoed with this request's server span (spec 013 FR-017). */
export const TRACEPARENT_HEADER = 'traceparent';

export const health: PublicHandler = (_request, response) => sendJson(response, 200, { status: 'ok' });

export const DEFAULT_ROUTES: readonly PublicRoute[] = [{ method: 'GET', path: '/health', public: true, handler: health }];

/** A protected response holds one person's data: neither CloudFront nor the browser may keep a copy. */
export const PRIVATE_CACHE_CONTROL = 'private, no-store';

// A malformed request target (for example `//`) has no URL: it gets a 400, not an unhandled rejection
function pathOf(url: string | undefined): string | undefined {
  try {
    return new URL(url ?? '/', 'http://localhost').pathname;
  } catch {
    return undefined;
  }
}

function requestId(request: IncomingMessage): string {
  const given = request.headers[REQUEST_ID_HEADER];
  return typeof given === 'string' && given !== '' ? given : randomUUID();
}

// Error bodies use the API contract's codes (spec 012 contracts/http-api.md); no CORS headers, the browser reaches the app on
// its own origin through a gateway route (research R6). Deny by default (spec 014): only a matched public route runs
// without a caller; every other request, an unknown path or a wrong method included, is resolved first, so a request
// without a caller learns nothing about which routes exist and reaches no handler, model or business data
export function createAppServer({ logger, resolveCaller, routes = DEFAULT_ROUTES, flush }: AppServerOptions): Server {
  return createServer((request, response) => {
    const id = requestId(request);
    response.setHeader(REQUEST_ID_HEADER, id);
    const method = request.method ?? 'GET';
    const path = pathOf(request.url);
    const match = path === undefined ? undefined : matchRoute(routes, method, path);
    // The HTTP semantic conventions' span name: the method and the route pattern, never the raw path (whose ids would
    // make every span name different); just the method when no route matched
    const name = match?.kind === 'found' ? `${method} ${match.path}` : method;
    const attributes = { 'http.request.method': method, ...(path !== undefined && { 'url.path': path }) };
    const handled = inSpan(name, { kind: 'server', attributes, parent: request.headers }, (span) => {
      if (span.traceparent !== undefined) {response.setHeader(TRACEPARENT_HEADER, span.traceparent);}
      // Inside the span, so they are its ids when tracing runs; made here once, so the catch below names the trace the
      // route wrote its rows with, tracing off too
      const ids = traceIds();
      // Everything logged while handling this request carries its ID (research R8)
      return withRequestContext(id, async () => {
        try {
          if (match === undefined) {sendJson(response, 400, { error: 'invalid_input' });}
          else {await dispatch({ request, response, match, route: name, ids, resolveCaller, logger });}
        } catch (error) {
          // A data error no route handled: the failure fields only, since its message may quote a value (FR-020)
          logger.error('request failed', { traceId: ids.traceId, ...failureFields(error) });
          if (!response.headersSent) {sendJson(response, 500, { error: 'internal' });}
          // A response that already started cannot carry the error; end it so the client is not left waiting
          else if (!response.writableEnded) {response.destroy();}
        }
        // The span covers the whole response; a destroyed one counts as finished too
        await finished(response).catch(() => undefined);
        span.setAttributes({ 'http.response.status_code': response.statusCode });
        // The HTTP semantic conventions mark a server span failed for a 5xx only, with the status as its type
        if (response.statusCode >= 500) {span.fail(String(response.statusCode));}
        logger.info('request', { method: request.method, path: path ?? request.url, status: response.statusCode });
      });
    });
    void handled
      .then(() => flush?.())
      .catch((error: unknown) => logger.error('sending the request span failed', { error: error instanceof Error ? error.message : String(error) }));
  });
}

interface Dispatch {
  readonly request: IncomingMessage;
  readonly response: ServerResponse;
  readonly match: RouteMatch;
  /** The span's name, the matched pattern or the method alone, which the refusal log names the route by. */
  readonly route: string;
  readonly ids: RequestContext['ids'];
  readonly resolveCaller: AuthStrategy['resolve'];
  readonly logger: Logger;
}

// A matched public route runs as it is; anything else needs a caller before it gets its 404, 405 or handler
async function dispatch({ request, response, match, route, ids, resolveCaller, logger }: Dispatch): Promise<void> {
  if (match.kind === 'found' && 'public' in match.route) {return match.route.handler(request, response, { params: match.params, ids });}
  const resolved = await resolveCaller(request);
  if (!resolved.ok) {
    const { error, reason, login } = resolved.refusal;
    const status = REFUSAL_STATUS[error];
    // The reason and the login only: never a token, a cookie or the authorization header
    logger.warn('auth refused', { traceId: ids.traceId, route, status, reason, ...(login !== undefined && { login }) });
    response.setHeader('cache-control', 'no-store');
    return sendJson(response, status, { error });
  }
  response.setHeader('cache-control', PRIVATE_CACHE_CONTROL);
  if (match.kind === 'not-found') {return sendJson(response, 404, { error: 'not_found' });}
  if (match.kind === 'method-not-allowed') {
    response.setHeader('allow', match.allow.join(', '));
    return sendJson(response, 405, { error: 'invalid_input' });
  }
  return match.route.handler(request, response, { params: match.params, caller: resolved.caller, ids });
}

export type ExitCode = 0 | 1;

// Stops accepting, lets in-flight requests finish, closes idle connections; 1 if timeoutMs passes first (FR-012)
export function shutdown(server: Server, timeoutMs: number): Promise<ExitCode> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      server.closeAllConnections();
      resolve(1);
    }, timeoutMs);
    server.close(() => {
      clearTimeout(timer);
      resolve(0);
    });
    server.closeIdleConnections();
  });
}
