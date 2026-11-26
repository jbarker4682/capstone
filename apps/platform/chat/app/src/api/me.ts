import { meResponse } from 'runtime-agnostic-chat-contracts';
import { sendJson } from './body.ts';
import type { Route } from './router.ts';

/**
 * `GET /me` (spec 014 contracts/auth-and-api.md): the signed-in caller, as the server resolved them. A protected
 * route, so it answers only once a caller is resolved, and the host shows its Sign-in prompt on the `401`.
 */
export function meRoute(): Route {
  return {
    method: 'GET',
    path: '/me',
    handler: (_request, response, { caller }) =>
      sendJson(
        response,
        200,
        meResponse.parse({ userId: caller.userId, login: caller.login, firstName: caller.firstName, lastName: caller.lastName, role: caller.role, title: caller.title }),
      ),
  };
}
