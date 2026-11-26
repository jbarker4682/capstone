import { IncomingMessage } from 'node:http';
import { Socket } from 'node:net';
import { clearedSessionCookie, SESSION_COOKIE, SESSION_COOKIE_PATH, sessionCookie, sessionTokenOf } from '../session-cookie.ts';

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

const ATTRIBUTES = ['HttpOnly', 'Secure', 'SameSite=Strict', `Path=${SESSION_COOKIE_PATH}`];

describe('the session cookie', () => {
  it('holds the token, only for the chat API, out of page script, living as long as the token', () => {
    expect(parsed(sessionCookie('token.value.sig', 3600))).toEqual({ pair: `${SESSION_COOKIE}=token.value.sig`, attributes: [...ATTRIBUTES, 'Max-Age=3600'] });
  });

  it('is cleared with the same name and attributes, empty and expired at once', () => {
    expect(parsed(clearedSessionCookie())).toEqual({ pair: `${SESSION_COOKIE}=`, attributes: [...ATTRIBUTES, 'Max-Age=0'] });
  });
});

describe('sessionTokenOf', () => {
  it('reads the token from the cookie header among other cookies', () => {
    expect(sessionTokenOf(request({ cookie: `other=1; ${SESSION_COOKIE}=abc.def.ghi; last=2` }))).toBe('abc.def.ghi');
  });

  it.each([
    ['no cookie header', {}],
    ['an authorization header only', { authorization: 'Bearer abc.def.ghi' }],
    ['other cookies only', { cookie: `other=1; ${SESSION_COOKIE}x=abc` }],
    ['an empty session cookie', { cookie: `${SESSION_COOKIE}=` }],
  ])('gives no token for %s', (_case, headers) => {
    expect(sessionTokenOf(request(headers))).toBeUndefined();
  });
});
