import type { IncomingMessage } from 'node:http';

/**
 * The value of the cookie `name` from the request's `cookie` header, or undefined when the header lacks it or holds it
 * empty. Core plumbing: each sign-in option reads its own cookie through it, so none parses the header its own way.
 */
export function cookieValue(request: IncomingMessage, name: string): string | undefined {
  const header = request.headers.cookie;
  if (header === undefined) {return undefined;}
  for (const pair of header.split(';')) {
    const at = pair.indexOf('=');
    if (at === -1 || pair.slice(0, at).trim() !== name) {continue;}
    const value = pair.slice(at + 1).trim();
    return value === '' ? undefined : value;
  }
  return undefined;
}
