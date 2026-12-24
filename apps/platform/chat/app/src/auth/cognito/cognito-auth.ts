import type { Fetcher } from 'aws-jwt-verify/https';
import type { AuthInputs, AuthOption, AuthStrategy, Resolution } from '../auth-strategy.ts';
import { resolvePerson } from '../find-person.ts';
import { COGNITO_ISSUER, readCognitoSettings, type CognitoSettings } from './cognito-settings.ts';
import { sessionTokenOf } from './session-cookie.ts';
import { sessionRoutes, unavailableSessionRoutes } from './session-routes.ts';
import { exchangeCode } from './token-exchange.ts';
import { createSessionVerifier } from './verify-session-token.ts';

/** What a test replaces: the source of the pool's keys. */
export interface CognitoSeams {
  readonly fetcher?: Fetcher;
}

/**
 * The `cognito` option (spec 014 Option 2b): the caller comes only from the session cookie's access token, checked
 * against the pool, then from the active person its `username` names. Tests give a test pool id, a key fetcher, and a
 * token endpoint stub's address as the domain.
 */
export function createCognitoAuth(settings: CognitoSettings, { people, logger }: AuthInputs, { fetcher }: CognitoSeams = {}): AuthStrategy {
  const verify = createSessionVerifier({ userPoolId: settings.userPoolId, clientId: settings.clientId, ...(fetcher !== undefined && { fetcher }) });
  const callerOf = async (token: string): Promise<Resolution> => {
    const checked = await verify(token);
    if (!checked.ok) {return checked;}
    return resolvePerson(people, checked.login, logger);
  };
  return {
    resolve: async (request) => {
      const token = sessionTokenOf(request);
      if (token === undefined) {return { ok: false, refusal: { error: 'unauthorized', reason: 'no_session' } };}
      return callerOf(token);
    },
    routes: sessionRoutes({ redirectUri: settings.redirectUri, exchange: (grant) => exchangeCode(settings, grant), verify, callerOf, logger }),
  };
}

/**
 * The strategy when a `COGNITO_*` setting is missing or invalid: the service still starts (its health and trace relay
 * need none), and every protected request and `POST /session` answers `503` (`settings`). One start error names the
 * settings, never their values.
 */
function unavailableCognitoAuth(names: readonly string[], { logger }: AuthInputs): AuthStrategy {
  logger.error('sign-in settings missing or invalid', { settings: names });
  return {
    resolve: () => Promise.resolve({ ok: false, refusal: { error: 'unavailable', reason: 'settings' } }),
    routes: unavailableSessionRoutes(logger),
  };
}

export const cognitoAuth: AuthOption = {
  read(env) {
    if (env[COGNITO_ISSUER] !== undefined) {return { ok: false, errors: [`${COGNITO_ISSUER} must not be set: the issuer comes from COGNITO_USER_POOL_ID`] };}
    const read = readCognitoSettings(env);
    if (!read.ok) {return { ok: true, build: (inputs) => unavailableCognitoAuth(read.names, inputs) };}
    return { ok: true, build: (inputs) => createCognitoAuth(read.settings, inputs) };
  },
};
