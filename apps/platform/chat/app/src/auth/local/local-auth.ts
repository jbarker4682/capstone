import { LOGIN_RULE } from 'platform-shared-iam-data';
import { readSetting, type Setting } from 'runtime-agnostic-shared-config';
import type { AuthInputs, AuthOption, AuthStrategy } from '../auth-strategy.ts';
import { resolvePerson } from '../find-person.ts';

// The profile's own login rule, so a setting the database would refuse is refused at start
const LOGIN = new RegExp(LOGIN_RULE);

/** The seeded local developer's login (spec 014 data-model.md), `OWNER_ID`'s default. */
export const LOCAL_OWNER_LOGIN = 'local.developer';

/**
 * The login every request acts as, locally and in tests. It goes through the same active-person lookup as a
 * signed-in session, so a login that names no active person is refused, not trusted.
 */
export const OWNER_ID: Setting<string> = {
  name: 'OWNER_ID',
  default: LOCAL_OWNER_LOGIN,
  parse: (raw) => (LOGIN.test(raw) ? raw : undefined),
  expected: `a login matching ${LOGIN_RULE}`,
};

export interface LocalAuthSettings {
  readonly login: string;
}

/**
 * The `local` option: no session, no Cognito; every request is the person `login` names. It has no routes, so
 * `POST` and `DELETE /session` answer `404`.
 */
export function createLocalAuth({ login }: LocalAuthSettings, { people, logger }: AuthInputs): AuthStrategy {
  return { resolve: () => resolvePerson(people, login, logger), routes: [] };
}

export const localAuth: AuthOption = {
  read(env) {
    const owner = readSetting(env, OWNER_ID);
    if ('error' in owner) return { ok: false, errors: [owner.error] };
    return { ok: true, build: (inputs) => createLocalAuth({ login: owner.value }, inputs) };
  },
};
