// PostgreSQL's text holds no NUL, and jsonb refuses its escape and a lone surrogate's (PostgreSQL 18 docs 8.3 and
// 8.14). U+FFFD takes each one's place, as String.prototype.toWellFormed does for a surrogate; that method is ES2024,
// past this workspace's es2022 lib. With the u flag a surrogate pair is one code point, so only a half alone matches
const LONE_SURROGATE = /\p{Surrogate}/gu;
const REPLACEMENT = '�';

/** `text` as PostgreSQL can store it: each NUL and each lone surrogate becomes U+FFFD; anything else is kept. */
export function storableText(text: string): string {
  return text.replaceAll('\u0000', REPLACEMENT).replace(LONE_SURROGATE, REPLACEMENT);
}

/** A JSON-like value with every string in it, keys too, made storable; other values as they are. */
export function storableValue(value: unknown): unknown {
  if (typeof value === 'string') {return storableText(value);}
  if (Array.isArray(value)) {return value.map(storableValue);}
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [storableText(key), storableValue(item)]));
  }
  return value;
}
