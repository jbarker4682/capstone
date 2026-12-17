import { LONE_SURROGATE, REPLACEMENT } from '../constants.ts';

/** `text` as PostgreSQL can store it: each NUL and each lone surrogate becomes U+FFFD; anything else is kept. */
export function storableText(text: string): string {
  return text.replaceAll('\u0000', REPLACEMENT).replace(LONE_SURROGATE, REPLACEMENT);
}
