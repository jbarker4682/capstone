import { setPageDesignSystem } from './page-design-system.ts';
import { defaultDesignSystem, isDesignSystemKey, type DesignSystemKey } from './systems.ts';

/**
 * Kept per browser, not per person (owner, 2026-11-25): the picker shows only after sign-in, the choice outlives it.
 * The library owns it so any page can show the picker (#325: the Design system page does) while the host applies it.
 */
export const DESIGN_SYSTEM_STORAGE_KEY = 'capstone.design-system';

/** The stored choice, or the default when none is stored, it names no registered option, or storage can't be read. */
export function storedDesignSystem(storage: Pick<Storage, 'getItem'>): DesignSystemKey {
  let value: string | null;
  try {
    value = storage.getItem(DESIGN_SYSTEM_STORAGE_KEY);
  } catch {
    return defaultDesignSystem;
  }
  return isDesignSystemKey(value) ? value : defaultDesignSystem;
}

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

/** Once at page load, before the first render, so nothing shows in the default first. */
export function applyStoredDesignSystem(storage: Pick<Storage, 'getItem'>): void {
  setPageDesignSystem(storedDesignSystem(storage));
}
