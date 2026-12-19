import { LOGIN_RULE } from 'platform-shared-iam-data';
import { readSetting, type Setting } from 'runtime-agnostic-shared-config';
import type { AuthInputs, AuthOption, AuthStrategy } from '../auth-strategy.ts';
import { listPeople, resolvePerson } from '../find-person.ts';
import { isLogin, personLoginOf } from './person-cookie.ts';
import { personRoutes } from './person-routes.ts';

/** The seeded local developer's login (spec 014 data-model.md), `OWNER_ID`'s default. */
export const LOCAL_OWNER_LOGIN = 'local.developer';

/**
 * The login a request acts as when no person is chosen, locally and in tests. It goes through the same active-person
 * lookup as a signed-in session, so a login that names no active person is refused, not trusted. The profile's own
 * login rule checks it, so a setting the database would refuse is refused at start.
 */
export const OWNER_ID: Setting<string> = {
  name: 'OWNER_ID',
  default: LOCAL_OWNER_LOGIN,
  parse: (raw) => (isLogin(raw) ? raw : undefined),
  expected: `a login matching ${LOGIN_RULE}`,
};

export interface LocalAuthSettings {
  readonly login: string;
}

/**
 * The `local` option: no Cognito; a request is the person the person cookie names, else the person `login` names,
 * through the active-person lookup either way, so a cookie naming no active person is refused, not trusted. Its
 * routes list the active persons and choose or clear the cookie (#335).
 */
export function createLocalAuth({ login }: LocalAuthSettings, { people, logger }: AuthInputs): AuthStrategy {
  const resolve = (chosen: string) => resolvePerson(people, chosen, logger);
  return {
    resolve: (request) => resolve(personLoginOf(request) ?? login),
    routes: personRoutes({ list: async () => listPeople(await people()), resolve, logger }),
  };
}

export const localAuth: AuthOption = {
  read(env) {
    const owner = readSetting(env, OWNER_ID);
    if ('error' in owner) {return { ok: false, errors: [owner.error] };}
    return { ok: true, build: (inputs) => createLocalAuth({ login: owner.value }, inputs) };
  },
};
