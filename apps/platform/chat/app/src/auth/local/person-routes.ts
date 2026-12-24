import type { ServerResponse } from 'node:http';
import { failureFields } from 'platform-shared-iam-data';
import type { Logger } from 'platform-shared-logging';
import { localSessionRequest, peopleResponse } from 'runtime-agnostic-chat-contracts';
import { readJson, sendJson } from '../../api/body.ts';
import type { PublicContext, PublicHandler, PublicRoute } from '../../api/router.ts';
import { REFUSAL_STATUS, type Caller, type Refusal, type Resolution } from '../auth-strategy.ts';
import { clearedPersonCookie, isLogin, personCookie, personLoginOf } from './person-cookie.ts';

const PEOPLE_PATH = '/people';
const SESSION_PATH = '/session';

const LIST = `GET ${PEOPLE_PATH}`;
const CHOOSE = `POST ${SESSION_PATH}`;
const CLEAR = `DELETE ${SESSION_PATH}`;

export interface PersonRoutesOptions {
  /** Every active person, ordered by login; throws when the lookup fails. */
  readonly list: () => Promise<readonly Caller[]>;
  /** The active-person lookup every request ends with, so a person is chosen only when acting as them resolves. */
  readonly resolve: (login: string) => Promise<Resolution>;
  readonly logger: Logger;
}

/**
 * The `local` option's public routes (#335), which let a local run switch the person it acts as without a restart:
 * `GET /people` lists the active persons the name menu offers; `POST /session` sets the person cookie once the posted
 * login fits the login rule and names an active person, and sets none otherwise; `DELETE /session` clears it, so
 * requests act as `OWNER_ID` again. Each answers `no-store`: who is active, and who is chosen, change.
 */
export function personRoutes({ list, resolve, logger }: PersonRoutesOptions): PublicRoute[] {
  // Never a cookie: the reason, and the login once it fits the rule
  const refuse = (response: ServerResponse, route: string, { ids }: PublicContext, refusal: Refusal): void => {
    const status = REFUSAL_STATUS[refusal.error];
    logger.warn('local person refused', { traceId: ids.traceId, route, status, reason: refusal.reason, ...(refusal.login !== undefined && { login: refusal.login }) });
    sendJson(response, status, { error: refusal.error });
  };

  const listPeople: PublicHandler = async (_request, response, context) => {
    response.setHeader('cache-control', 'no-store');
    let people: readonly Caller[];
    try {
      people = await list();
    } catch (error) {
      // By its failure fields only, as a failed sign-in lookup is logged: a message may quote a value
      logger.warn('person list failed', { traceId: context.ids.traceId, route: LIST, ...failureFields(error) });
      return sendJson(response, REFUSAL_STATUS.unavailable, { error: 'unavailable' });
    }
    sendJson(response, 200, peopleResponse.parse({ people: people.map(({ login, firstName, lastName, title }) => ({ login, firstName, lastName, title })) }));
  };

  const choose: PublicHandler = async (request, response, context) => {
    response.setHeader('cache-control', 'no-store');
    const body = await readJson(request, localSessionRequest);
    if (!body.ok) {return sendJson(response, body.status, body.body);}
    if (!isLogin(body.value.login)) {return refuse(response, CHOOSE, context, { error: 'unauthorized', reason: 'login_rule' });}
    const resolved = await resolve(body.value.login);
    if (!resolved.ok) {return refuse(response, CHOOSE, context, resolved.refusal);}
    logger.info('local person chosen', { traceId: context.ids.traceId, route: CHOOSE, login: resolved.caller.login });
    response.writeHead(204, { 'set-cookie': personCookie(resolved.caller.login) });
    response.end();
  };

  // Needs no caller and always clears, whatever the cookie holds; the login is logged when it still fits the rule
  const clear: PublicHandler = (request, response, { ids }) => {
    const login = personLoginOf(request);
    logger.info('local person cleared', { traceId: ids.traceId, route: CLEAR, ...(login !== undefined && { login }) });
    response.writeHead(204, { 'cache-control': 'no-store', 'set-cookie': clearedPersonCookie() });
    response.end();
  };

  return [
    { method: 'GET', path: PEOPLE_PATH, public: true, handler: listPeople },
    { method: 'POST', path: SESSION_PATH, public: true, handler: choose },
    { method: 'DELETE', path: SESSION_PATH, public: true, handler: clear },
  ];
}
