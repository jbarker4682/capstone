import { setPageDesignSystem } from './set-page-design-system.ts';
import { storedDesignSystem } from './stored-design-system.ts';

/** Once at page load, before the first render, so nothing shows in the default first. */
export function applyStoredDesignSystem(storage: Pick<Storage, 'getItem'>): void {
  setPageDesignSystem(storedDesignSystem(storage));
}
