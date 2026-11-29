import { IncomingMessage } from 'node:http';
import { Socket } from 'node:net';
import { LOGIN_RULE } from 'platform-shared-iam-data';
import { randomSource } from 'tools-test-isolated/generate';
import { SEEDS } from '../../../../tests/support/generated-data.ts';
import { clearedPersonCookie, isLogin, LOCAL_PERSON_COOKIE, LOCAL_PERSON_COOKIE_PATH, personCookie, personLoginOf } from '../person-cookie.ts';

function request(headers: Record<string, string>): IncomingMessage {
  const message = new IncomingMessage(new Socket());
  message.headers = headers;
  return message;
}

// The attributes, parsed from a Set-Cookie value: name=value first, then each attribute
function parsed(cookie: string): { pair: string; attributes: string[] } {
  const [pair = '', ...attributes] = cookie.split('; ');
  return { pair, attributes };
}

// No Secure: a local run is plain http
const ATTRIBUTES = ['HttpOnly', 'SameSite=Strict', `Path=${LOCAL_PERSON_COOKIE_PATH}`];

const LOGIN = new RegExp(LOGIN_RULE);

describe.each(SEEDS)('the local person cookie (seed %i)', (seed) => {
  const random = randomSource(seed);
  // Generated logins: two lower-case words, as the rule allows
  const login = `${random.word(1, 20)}.${random.word(1, 20)}`;

  it('generates logins the rule accepts', () => {
    expect(login).toMatch(LOGIN);
  });

  it('names the login, only for the chat API, out of page script, for the browser session', () => {
    expect(parsed(personCookie(login))).toEqual({ pair: `${LOCAL_PERSON_COOKIE}=${login}`, attributes: ATTRIBUTES });
  });

  it('is cleared with the same name and attributes, empty and expired at once', () => {
    expect(parsed(clearedPersonCookie())).toEqual({ pair: `${LOCAL_PERSON_COOKIE}=`, attributes: [...ATTRIBUTES, 'Max-Age=0'] });
  });

  it('reads the login among other cookies', () => {
    expect(personLoginOf(request({ cookie: `${random.key()}x=1; ${LOCAL_PERSON_COOKIE}=${login}` }))).toBe(login);
  });

  it.each([
    ['no cookie header', () => ({})],
    ['an empty cookie', () => ({ cookie: `${LOCAL_PERSON_COOKIE}=` })],
    ['an upper-case login', () => ({ cookie: `${LOCAL_PERSON_COOKIE}=${login.toUpperCase()}` })],
    ['a login starting with a digit', () => ({ cookie: `${LOCAL_PERSON_COOKIE}=${random.int(0, 9)}${login}` })],
    ['a login over the rule length', () => ({ cookie: `${LOCAL_PERSON_COOKIE}=${login}${random.word(64, 70)}` })],
  ])('names nobody for %s', (_case, headers) => {
    expect(personLoginOf(request(headers()))).toBeUndefined();
  });

  it('checks a login by the profile rule', () => {
    expect(isLogin(login)).toBe(true);
    expect(isLogin(login.toUpperCase())).toBe(false);
    expect(isLogin(` ${login}`)).toBe(false);
  });
});
