import type { Resolution } from 'federation-core';

/**
 * Computes the `Frame` view key identifying the active view (`remote:<id>`, `home`, or `notFound`).
 */
export function viewKey(resolution: Resolution): string {
  return resolution.routeType === 'remote'
    ? `remote:${resolution.remote.id}`
    : resolution.routeType;
}
