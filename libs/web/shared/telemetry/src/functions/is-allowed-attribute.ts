import type { BrowserSpanAttribute } from 'runtime-agnostic-shared-telemetry-contracts';
import { ALLOWED_ATTRIBUTES } from '../constants.ts';

export function isAllowedAttribute(key: string): key is BrowserSpanAttribute {
  return ALLOWED_ATTRIBUTES.has(key);
}
