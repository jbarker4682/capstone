import { applyOverrides, parseRegistry, type AppliedOverrides, type Overrides } from 'federation-core';

/**
 * Fetches and validates the registry document, then points overridden entries at their override
 * locations.
 */
export async function loadRegistry(
  url: string,
  overrides: Overrides,
  fetchFn: typeof fetch = fetch,
): Promise<AppliedOverrides> {
  const response = await fetchFn(url);

  if (!response.ok) {
    throw new Error(`registry: could not load ${url} (HTTP ${response.status})`);
  }

  const registry = parseRegistry(await response.json());

  return applyOverrides(registry, overrides);
}
