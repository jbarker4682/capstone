import { DEFAULT_DESIGN_SYSTEM, DESIGN_SYSTEM_STORAGE_KEY } from '../constants.ts';
import type { DesignSystemKey } from '../types.ts';
import { isDesignSystemKey } from './is-design-system-key.ts';

/** The stored choice, or the default when none is stored, it names no registered option, or storage can't be read. */
export function storedDesignSystem(storage: Pick<Storage, 'getItem'>): DesignSystemKey {
  let value: string | null;

  try {
    value = storage.getItem(DESIGN_SYSTEM_STORAGE_KEY);
  } catch {
    return DEFAULT_DESIGN_SYSTEM;
  }

  return isDesignSystemKey(value) ? value : DEFAULT_DESIGN_SYSTEM;
}
