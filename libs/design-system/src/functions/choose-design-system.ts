import { DESIGN_SYSTEM_STORAGE_KEY } from '../constants.ts';
import type { DesignSystemKey } from '../types.ts';
import { setPageDesignSystem } from './set-page-design-system.ts';

/** Applies the choice to the page, which every micro-frontend's root follows, then keeps it. */
export function chooseDesignSystem(storage: Pick<Storage, 'setItem'>, key: DesignSystemKey): void {
  setPageDesignSystem(key);

  // A full or blocked storage throws; the page has switched anyway, only the memory of the choice is lost (PR 314)
  try {
    storage.setItem(DESIGN_SYSTEM_STORAGE_KEY, key);
  } catch {
    // Nothing to do: the next page load shows the default
  }
}
