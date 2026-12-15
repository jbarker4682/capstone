import { PAGE_DESIGN_SYSTEM_ATTRIBUTE } from '../constants.ts';
import type { DesignSystemKey } from '../types.ts';

export function setPageDesignSystem(key: DesignSystemKey): void {
  document.documentElement.setAttribute(PAGE_DESIGN_SYSTEM_ATTRIBUTE, key);
}
