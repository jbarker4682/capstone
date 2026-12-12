import { parseOverrides, type AppliedOverrides } from 'federation-core';

import { loadRegistry } from './load-registry.ts';
import { saveOverrides, storedOverrides } from './overrides.ts';

/**
 * Reads the registry URL from `<meta name="mfe-registry">`, applies any query-string or stored
 * developer overrides, persists them, and fetches the validated registry.
 */
export async function startRegistry(): Promise<AppliedOverrides> {
  const url = document.querySelector('meta[name="mfe-registry"]')?.getAttribute('content');

  if (!url) {
    throw new Error('registry: the page has no <meta name="mfe-registry"> URL');
  }

  const { overrides } = parseOverrides(window.location.search, storedOverrides());
  saveOverrides(overrides);

  return loadRegistry(url, overrides);
}
