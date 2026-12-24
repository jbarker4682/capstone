import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Logger } from 'platform-shared-logging';
import { sessionRequest } from 'runtime-agnostic-chat-contracts';
import { readJson, sendJson } from '../../api/body.ts';
import type { PublicContext, PublicRoute } from '../../api/router.ts';
import { REFUSAL_STATUS, type Refusal, type Resolution } from '../auth-strategy.ts';
import { clearedSessionCookie, sessionCookie, sessionTokenOf } from './session-cookie.ts';
import type { CodeGrant, Exchange } from './token-exchange.ts';
import type { TokenCheck } from './verify-session-token.ts';

const SESSION_PATH = '/session';

const START = `POST ${SESSION_PATH}`;
const END = `DELETE ${SESSION_PATH}`;

export interface SessionRoutesOptions {
  /** `COGNITO_REDIRECT_URI`: the one `redirectUri` accepted, and its origin the one `Origin`. */
  readonly redirectUri: string;
  /** Trades the code at the token endpoint. */
  readonly exchange: (grant: CodeGrant) => Promise<Exchange>;
  /** Checks a token alone, for the sign-out log. */
  readonly verify: (token: string) => Promise<TokenCheck>;
  /** Checks a token and finds its active person, as every protected request does. */
  readonly callerOf: (token: string) => Promise<Resolution>;
  readonly logger: Logger;
}

// Never the token or a cookie: the reason, and the login once a token verified
function refuse(response: ServerResponse, logger: Logger, { ids }: PublicContext, refusal: Refusal): void {
  const status = REFUSAL_STATUS[refusal.error];
  logger.warn('session refused', { traceId: ids.traceId, route: START, status, reason: refusal.reason, ...(refusal.login !== undefined && { login: refusal.login }) });
  sendJson(response, status, { error: refusal.error });
}

/**
 * `DELETE /session`: needs no caller and always answers `204` with the cleared cookie, whatever the cookie holds
 * (expired, tampered, none). The login is logged when the cookie still verified, so a sign-out is traceable to a person.
 */
function endSessionRoute(loginOf: (token: string) => Promise<string | undefined>, logger: Logger): PublicRoute {
  return {
    method: 'DELETE',
    path: SESSION_PATH,
    public: true,
    handler: async (request, response, { ids }) => {
      const token = sessionTokenOf(request);
      const login = token === undefined ? undefined : await loginOf(token);
      logger.info('session ended', { traceId: ids.traceId, route: END, ...(login !== undefined && { login }) });
      response.writeHead(204, { 'cache-control': 'no-store', 'set-cookie': clearedSessionCookie() });
      response.end();
    },
  };
}

/**
 * The `cognito` option's session routes (spec 014 Option 2b). `POST /session`: the `Origin` must be the redirect's
 * origin exactly, the body a `sessionRequest`, its `redirectUri` the configured one exactly; then the code is traded,
 * the token checked and its person found; only then the session cookie is set, living as long as the token. Each
 * refusal sets no cookie.
 */
export function sessionRoutes({ redirectUri, exchange, verify, callerOf, logger }: SessionRoutesOptions): PublicRoute[] {
  const origin = new URL(redirectUri).origin;
  // A token that fails its check, or a check that throws, names nobody: the sign-out still clears the cookie
  const loginOf = async (token: string): Promise<string | undefined> => {
    try {
      const checked = await verify(token);
      return checked.ok ? checked.login : undefined;
    } catch {
      return undefined;
    }
  };
  const start = async (request: IncomingMessage, response: ServerResponse, context: PublicContext): Promise<void> => {
    response.setHeader('cache-control', 'no-store');
    if (request.headers.origin !== origin) {return refuse(response, logger, context, { error: 'unauthorized', reason: 'origin' });}
    const body = await readJson(request, sessionRequest);
    if (!body.ok) {return sendJson(response, body.status, body.body);}
    if (body.value.redirectUri !== redirectUri) {return refuse(response, logger, context, { error: 'unauthorized', reason: 'redirect_uri' });}
    const exchanged = await exchange({ code: body.value.code, codeVerifier: body.value.codeVerifier });
    if (!exchanged.ok) {return refuse(response, logger, context, exchanged.refusal);}
    const resolved = await callerOf(exchanged.accessToken);
    if (!resolved.ok) {return refuse(response, logger, context, resolved.refusal);}
    logger.info('session started', { traceId: context.ids.traceId, route: START, login: resolved.caller.login, expiresIn: exchanged.expiresIn });
    response.writeHead(204, { 'set-cookie': sessionCookie(exchanged.accessToken, exchanged.expiresIn) });
    response.end();
  };
  return [{ method: 'POST', path: SESSION_PATH, public: true, handler: start }, endSessionRoute(loginOf, logger)];
}

/**
 * The session routes when the `COGNITO_*` settings are missing or invalid: `POST /session` answers `503`
 * (`settings`), and `DELETE /session` still clears the cookie, which needs no setting.
 */
export function unavailableSessionRoutes(logger: Logger): PublicRoute[] {
  return [
    {
      method: 'POST',
      path: SESSION_PATH,
      public: true,
      handler: (_request, response, context) => {
        response.setHeader('cache-control', 'no-store');
        refuse(response, logger, context, { error: 'unavailable', reason: 'settings' });
      },
    },
    endSessionRoute(() => Promise.resolve(undefined), logger),
  ];
}
