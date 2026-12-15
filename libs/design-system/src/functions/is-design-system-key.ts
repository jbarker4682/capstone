import { DESIGN_SYSTEMS } from '../constants.ts';
import type { DesignSystemKey } from '../types.ts';

export function isDesignSystemKey(value: unknown): value is DesignSystemKey {
  return typeof value === 'string' && Object.hasOwn(DESIGN_SYSTEMS, value);
}
