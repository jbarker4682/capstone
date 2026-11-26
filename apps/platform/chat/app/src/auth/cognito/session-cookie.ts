import type { IncomingMessage } from 'node:http';

/** The session cookie, which holds the access token where page script cannot read it (spec 014 Option 2b). */
export const SESSION_COOKIE = 'capstone_demo_session';

/**
 * The browser's path to the chat API: CloudFront serves it under `/api/chat`, and Lambda Web Adapter strips that
 * before the app sees the request (tools/infra demo-stack.ts `CHAT_API_PATH`), so the browser sends the cookie only
 * to the chat API.
 */
export const SESSION_COOKIE_PATH = '/api/chat';

// Always Secure: no composition drops it (spec 014 Phase 3 D3)
const ATTRIBUTES = `HttpOnly; Secure; SameSite=Strict; Path=${SESSION_COOKIE_PATH}`;

/** The `Set-Cookie` value that starts a session, living `maxAge` seconds, as long as the token. */
export function sessionCookie(token: string, maxAge: number): string {
  return `${SESSION_COOKIE}=${token}; ${ATTRIBUTES}; Max-Age=${maxAge}`;
}

/** The `Set-Cookie` value that ends a session: the same name, path and attributes, empty and expired at once. */
export function clearedSessionCookie(): string {
  return `${SESSION_COOKIE}=; ${ATTRIBUTES}; Max-Age=0`;
}

/**
 * The session token from the `cookie` header only. The `authorization` header is never read: CloudFront's origin
 * access control overwrites it with its own signature (#268).
 */
export function sessionTokenOf(request: IncomingMessage): string | undefined {
  const header = request.headers.cookie;
  if (header === undefined) return undefined;
  for (const pair of header.split(';')) {
    const at = pair.indexOf('=');
    if (at === -1 || pair.slice(0, at).trim() !== SESSION_COOKIE) continue;
    const value = pair.slice(at + 1).trim();
    return value === '' ? undefined : value;
  }
  return undefined;
}
