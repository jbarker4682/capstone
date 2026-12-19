import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Caller } from '../auth/auth-strategy.ts';

/** What every handler gets, a public one included. */
export interface PublicContext {
  /** Values of the path's `:name` segments, decoded. */
  params: Readonly<Record<string, string>>;
  /**
   * The request's trace ids, made once by the server: every row the request writes, and every line it logs, a failure
   * included, carries the same trace (FR-020).
   */
  ids: { readonly traceId: string; readonly spanId: string };
}

export interface RequestContext extends PublicContext {
  /** Who is calling, resolved by the server before the handler runs; whose data the request may touch (FR-016). */
  caller: Caller;
}

export type RouteHandler = (
  request: IncomingMessage,
  response: ServerResponse,
  context: RequestContext,
) => void | Promise<void>;

export type PublicHandler = (request: IncomingMessage, response: ServerResponse, context: PublicContext) => void | Promise<void>;

export interface Route {
  method: string;
  /** Literal segments and `:name` segments, e.g. `/turns/:id/refresh`. */
  path: string;
  handler: RouteHandler;
}

/**
 * A route on the public allow-list, which runs without a caller (spec 014 deny by default): health, the trace relay,
 * and the sign-in option's session routes.
 */
export interface PublicRoute {
  method: string;
  path: string;
  public: true;
  handler: PublicHandler;
}

export type RouteMatch =
  | { kind: 'found'; route: Route | PublicRoute; params: Record<string, string>; path: string }
  | { kind: 'method-not-allowed'; allow: string[] }
  | { kind: 'not-found' };

// Segment by segment, so a pattern matches only paths with the same number of segments
function matchPath(pattern: string, path: string): Record<string, string> | undefined {
  const wanted = pattern.split('/');
  const given = path.split('/');
  if (wanted.length !== given.length) {return undefined;}
  const params: Record<string, string> = {};
  for (const [index, segment] of wanted.entries()) {
    const value = given[index] ?? '';
    if (!segment.startsWith(':')) {
      if (segment !== value) {return undefined;}
      continue;
    }
    if (value === '') {return undefined;}
    try {
      params[segment.slice(1)] = decodeURIComponent(value);
    } catch {
      // A malformed percent-encoding names no resource
      return undefined;
    }
  }
  return params;
}

export function matchRoute(routes: readonly (Route | PublicRoute)[], method: string, path: string): RouteMatch {
  const allow: string[] = [];
  for (const route of routes) {
    const params = matchPath(route.path, path);
    if (params === undefined) {continue;}
    if (route.method === method) {return { kind: 'found', route, params, path: route.path };}
    allow.push(route.method);
  }
  return allow.length > 0 ? { kind: 'method-not-allowed', allow } : { kind: 'not-found' };
}
