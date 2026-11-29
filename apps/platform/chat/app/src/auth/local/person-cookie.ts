import type { IncomingMessage } from 'node:http';
import { LOGIN_RULE } from 'platform-shared-iam-data';
import { cookieValue } from '../cookie-value.ts';

/** The cookie naming the person a local run acts as, chosen from the name menu (#335). */
export const LOCAL_PERSON_COOKIE = 'capstone_local_person';

/**
 * The browser's path to the chat API: the local CDN serves it under `/api/chat` and strips that before the service sees
 * the request, so the browser sends the cookie only to the chat API.
 */
export const LOCAL_PERSON_COOKIE_PATH = '/api/chat';

// No Secure: local runs are plain http, and Safari does not treat http://localhost as secure, so it would drop a Secure
// cookie. The local option is never deployed (the demo stack picks cognito, whose cookie is always Secure)
const ATTRIBUTES = `HttpOnly; SameSite=Strict; Path=${LOCAL_PERSON_COOKIE_PATH}`;

// The profile's own login rule, so a value the database would refuse is never looked up
const LOGIN = new RegExp(LOGIN_RULE);

/** Whether `value` fits the profile's login rule. */
export function isLogin(value: string): boolean {
  return LOGIN.test(value);
}

/**
 * The `Set-Cookie` value that makes later requests act as `login`, an active person's checked login (the rule's
 * characters are all cookie-safe). No `Max-Age`: it lasts the browser session.
 */
export function personCookie(login: string): string {
  return `${LOCAL_PERSON_COOKIE}=${login}; ${ATTRIBUTES}`;
}

/** The `Set-Cookie` value that returns to `OWNER_ID`: the same name, path and attributes, empty and expired at once. */
export function clearedPersonCookie(): string {
  return `${LOCAL_PERSON_COOKIE}=; ${ATTRIBUTES}; Max-Age=0`;
}

/** The login the cookie names, only when it fits the login rule; anything else names nobody. */
export function personLoginOf(request: IncomingMessage): string | undefined {
  const value = cookieValue(request, LOCAL_PERSON_COOKIE);
  return value !== undefined && isLogin(value) ? value : undefined;
}
