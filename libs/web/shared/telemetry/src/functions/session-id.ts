import { SESSION_ID_BYTES } from '../constants.ts';
import { hexOf } from './hex-of.ts';

let current: string | undefined;

/**
 * One id per page load (module state; the host shares this module with the chat bundle, so both name the same session),
 * linking a page's Web Vitals and turn spans, which are separate traces.
 */
export function sessionId(): string {
  current ??= hexOf(crypto.getRandomValues(new Uint8Array(SESSION_ID_BYTES)));

  return current;
}
