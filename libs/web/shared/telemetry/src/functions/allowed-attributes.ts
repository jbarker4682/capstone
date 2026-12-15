import type { SpanAttributes } from '../types.ts';
import { isAllowedAttribute } from './is-allowed-attribute.ts';

/**
 * Keeps only allowlisted keys with a string, finite number or boolean value. The type stops a wrong key at compile
 * time; this stops one that arrives anyway, so no free text reaches the relay.
 */
export function allowedAttributes(attributes: Readonly<Record<string, unknown>>): SpanAttributes {
  const kept: SpanAttributes = {};

  for (const [key, value] of Object.entries(attributes)) {
    if (!isAllowedAttribute(key)) {
      continue;
    }

    if (typeof value === 'string' || typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))) {
      kept[key] = value;
    }
  }

  return kept;
}
