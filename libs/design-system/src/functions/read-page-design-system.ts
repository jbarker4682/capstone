import { DEFAULT_DESIGN_SYSTEM, PAGE_DESIGN_SYSTEM_ATTRIBUTE } from '../constants.ts';
import type { DesignSystemKey } from '../types.ts';
import { isDesignSystemKey } from './is-design-system-key.ts';

export function readPageDesignSystem(): DesignSystemKey {
  const value = document.documentElement.getAttribute(PAGE_DESIGN_SYSTEM_ATTRIBUTE);

  return isDesignSystemKey(value) ? value : DEFAULT_DESIGN_SYSTEM;
}
