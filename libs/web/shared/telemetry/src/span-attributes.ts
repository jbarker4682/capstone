import { BROWSER_SPAN_ATTRIBUTES, type BrowserSpanAttribute } from 'runtime-agnostic-shared-telemetry-contracts';

/** A browser span's attributes: only the allowlisted keys, each a string, number or boolean. */
export type SpanAttributes = Partial<Record<BrowserSpanAttribute, string | number | boolean>>;

const ALLOWED: ReadonlySet<string> = new Set(BROWSER_SPAN_ATTRIBUTES);

const isAllowed = (key: string): key is BrowserSpanAttribute => ALLOWED.has(key);

/**
 * Keeps only allowlisted keys with a string, finite number or boolean value. The type stops a wrong key at compile
 * time; this stops one that arrives anyway, so no free text reaches the relay.
 */
export function allowedAttributes(attributes: Readonly<Record<string, unknown>>): SpanAttributes {
  const kept: SpanAttributes = {};
  for (const [key, value] of Object.entries(attributes)) {
    if (!isAllowed(key)) continue;
    if (typeof value === 'string' || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))) kept[key] = value;
  }
  return kept;
}
