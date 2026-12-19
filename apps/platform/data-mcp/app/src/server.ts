import { randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { finished } from 'node:stream/promises';
import { failureFields } from 'platform-shared-fin-data';
import { withRequestContext, type Logger } from 'platform-shared-logging';
import { inSpan } from 'platform-shared-tracing';

export type Handler = (request: IncomingMessage, response: ServerResponse) => void | Promise<void>;

/** Path → handler; add the service's endpoints here. */
export type Routes = Record<string, Handler>;

export interface AppServerOptions {
  logger: Logger;
  routes?: Routes;
  /** Runs after each request's span ends, to send it before a Lambda instance freezes (as platform-chat-app does). */
  flush?: () => Promise<void>;
}

export const REQUEST_ID_HEADER = 'x-request-id';

export function sendJson(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { 'content-type': 'application/json' });
  response.end(JSON.stringify(body));
}

export const health: Handler = (_request, response) => sendJson(response, 200, { status: 'ok' });

export const DEFAULT_ROUTES: Routes = { '/health': health };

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

export function createAppServer({ logger, routes = DEFAULT_ROUTES, flush }: AppServerOptions): Server {
  return createServer((request, response) => {
    const id = requestId(request);
    response.setHeader(REQUEST_ID_HEADER, id);
    const path = pathOf(request.url);
    const handler = path === undefined ? undefined : routes[path];
    const method = request.method ?? 'GET';
    // The HTTP semantic conventions' span name: the method and the route, or just the method when none matched
    const name = handler === undefined ? method : `${method} ${path}`;
    const attributes = { 'http.request.method': method, ...(path !== undefined && { 'url.path': path }) };
    const handled = inSpan(name, { kind: 'server', attributes, parent: request.headers }, (span) =>
      // Everything logged while handling this request carries its ID (research R8)
      withRequestContext(id, async () => {
        try {
          if (path === undefined) {sendJson(response, 400, { error: 'bad request' });}
          else if (handler) {await handler(request, response);}
          else {sendJson(response, 404, { error: 'not found' });}
        } catch (error) {
          // The failure fields only, since a message may quote a value (FR-020); with tracing on, the logger adds the
          // span's ids
          logger.error('request failed', { ...failureFields(error) });
          if (!response.headersSent) {sendJson(response, 500, { error: 'internal error' });}
          // A response that already started cannot carry the error; end it so the client is not left waiting
          else if (!response.writableEnded) {response.destroy();}
        }
        // The span covers the whole response; a destroyed one counts as finished too
        await finished(response).catch(() => undefined);
        span.setAttributes({ 'http.response.status_code': response.statusCode });
        if (response.statusCode >= 500) {span.fail(String(response.statusCode));}
        logger.info('request', { method: request.method, path: path ?? request.url, status: response.statusCode });
      }),
    );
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
