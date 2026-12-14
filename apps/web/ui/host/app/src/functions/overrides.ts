import { OVERRIDE_PARAM, OVERRIDE_STORAGE_KEY, type Overrides } from 'federation-core';

// Storage throws when the browser blocks site data; overrides then last only while the URL carries them

/**
 * Reads serialized developer overrides from `sessionStorage`, returning `null` if unavailable.
 */
export function storedOverrides(): string | null {
  try {
    return sessionStorage.getItem(OVERRIDE_STORAGE_KEY);
  } catch {
    return null;
  }
}

/**
 * Keeps overrides set by URL active across navigation and reloads, until cleared.
 */
export function saveOverrides(overrides: Overrides): void {
  try {
    if (Object.keys(overrides).length > 0) {
      sessionStorage.setItem(OVERRIDE_STORAGE_KEY, JSON.stringify(overrides));
    }
  } catch {
    // see above
  }
}

/**
 * Forgets all overrides and reloads, because the registry (with overrides applied) is loaded once
 * per page.
 */
export function clearOverrides(): void {
  try {
    sessionStorage.removeItem(OVERRIDE_STORAGE_KEY);
  } catch {
    // see above
  }

  const url = new URL(window.location.href);
  url.searchParams.delete(OVERRIDE_PARAM);
  window.location.assign(url);
}
