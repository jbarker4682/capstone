import { randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import { withRequestContext, type Logger } from 'platform-shared-logging';
import { sendJson } from './api/body.ts';
import type { OwnerOf } from './api/owner.ts';
import { matchRoute, type Route, type RouteHandler } from './api/router.ts';

export interface AppServerOptions {
  logger: Logger;
  /** The one place a request gets its owner (FR-016). */
  ownerOf: OwnerOf;
  routes?: readonly Route[];
}

export const REQUEST_ID_HEADER = 'x-request-id';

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
export function createAppServer({ logger, ownerOf, routes = DEFAULT_ROUTES }: AppServerOptions): Server {
  return createServer((request, response) => {
    const id = requestId(request);
    response.setHeader(REQUEST_ID_HEADER, id);
    // Everything logged while handling this request carries its ID (research R8)
    void withRequestContext(id, async () => {
      const path = pathOf(request.url);
      try {
        const match = path === undefined ? undefined : matchRoute(routes, request.method ?? 'GET', path);
        if (match === undefined) sendJson(response, 400, { error: 'invalid_input' });
        else if (match.kind === 'not-found') sendJson(response, 404, { error: 'not_found' });
        else if (match.kind === 'method-not-allowed') {
          response.setHeader('allow', match.allow.join(', '));
          sendJson(response, 405, { error: 'invalid_input' });
        } else await match.handler(request, response, { params: match.params, ownerId: ownerOf(request) });
      } catch (error) {
        logger.error('request failed', { error: error instanceof Error ? error.message : String(error) });
        if (!response.headersSent) sendJson(response, 500, { error: 'internal' });
        // A response that already started cannot carry the error; end it so the client is not left waiting
        else if (!response.writableEnded) response.destroy();
      }
      logger.info('request', { method: request.method, path: path ?? request.url, status: response.statusCode });
    });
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
