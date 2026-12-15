import { useSyncExternalStore } from 'react';

import { readPageDesignSystem } from '../functions/read-page-design-system.ts';
import { subscribePageDesignSystem } from '../functions/subscribe-page-design-system.ts';

import type { DesignSystemKey } from '../types.ts';

/** The page's chosen option, or the default when none is set or the value is not a registered option. */
export function usePageDesignSystem(): DesignSystemKey {
  return useSyncExternalStore(subscribePageDesignSystem, readPageDesignSystem);
}
