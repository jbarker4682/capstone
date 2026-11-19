import { randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import { finished } from 'node:stream/promises';
import { failureFields } from 'platform-shared-iam-data';
import { withRequestContext, type Logger } from 'platform-shared-logging';
import { inSpan } from 'platform-shared-tracing';
import { sendJson } from './api/body.ts';
import type { OwnerOf } from './api/owner.ts';
import { matchRoute, type Route, type RouteHandler } from './api/router.ts';
import { traceIds } from './api/trace-ids.ts';

export interface AppServerOptions {
  logger: Logger;
  /** The one place a request gets its owner (FR-016). */
  ownerOf: OwnerOf;
  routes?: readonly Route[];
  /** Runs after each request's span ends, to send it before a Lambda instance freezes (critique R2-C26). */
  flush?: () => Promise<void>;
}

export const REQUEST_ID_HEADER = 'x-request-id';

/** W3C trace context: continued from the request, and echoed with this request's server span (spec 013 FR-017). */
export const TRACEPARENT_HEADER = 'traceparent';

export const health: RouteHandler = (_request, response) => sendJson(response, 200, { status: 'ok' });

export const DEFAULT_ROUTES: readonly Route[] = [{ method: 'GET', path: '/health', handler: health }];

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
// its own origin through a gateway route (research R6)
export function createAppServer({ logger, ownerOf, routes = DEFAULT_ROUTES, flush }: AppServerOptions): Server {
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
      if (span.traceparent !== undefined) response.setHeader(TRACEPARENT_HEADER, span.traceparent);
      // Inside the span, so they are its ids when tracing runs; made here once, so the catch below names the trace the
      // route wrote its rows with, tracing off too
      const ids = traceIds();
      // Everything logged while handling this request carries its ID (research R8)
      return withRequestContext(id, async () => {
        try {
          if (match === undefined) sendJson(response, 400, { error: 'invalid_input' });
          else if (match.kind === 'not-found') sendJson(response, 404, { error: 'not_found' });
          else if (match.kind === 'method-not-allowed') {
            response.setHeader('allow', match.allow.join(', '));
            sendJson(response, 405, { error: 'invalid_input' });
          } else await match.handler(request, response, { params: match.params, ownerId: ownerOf(request), ids });
        } catch (error) {
          // A data error no route handled: the failure fields only, since its message may quote a value (FR-020)
          logger.error('request failed', { traceId: ids.traceId, ...failureFields(error) });
          if (!response.headersSent) sendJson(response, 500, { error: 'internal' });
          // A response that already started cannot carry the error; end it so the client is not left waiting
          else if (!response.writableEnded) response.destroy();
        }
        // The span covers the whole response; a destroyed one counts as finished too
        await finished(response).catch(() => undefined);
        span.setAttributes({ 'http.response.status_code': response.statusCode });
        // The HTTP semantic conventions mark a server span failed for a 5xx only, with the status as its type
        if (response.statusCode >= 500) span.fail(String(response.statusCode));
        logger.info('request', { method: request.method, path: path ?? request.url, status: response.statusCode });
      });
    });
    void handled
      .then(() => flush?.())
      .catch((error: unknown) => logger.error('sending the request span failed', { error: error instanceof Error ? error.message : String(error) }));
  });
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
