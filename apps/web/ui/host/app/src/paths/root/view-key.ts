import type { Resolution } from 'federation-core';

/**
 * Computes the `Frame` view key identifying the active view (`entry:<id>`, `home`, or `not-found`).
 */
export function viewKey(resolution: Resolution): string {
  return resolution.kind === 'entry'
    ? `entry:${resolution.entry.id}`
    : resolution.kind;
}
