import type { CollapsiblePanelTiers } from '../types.ts';

export function tiersKey({ container, railBelow, hiddenBelow, contentMin }: CollapsiblePanelTiers): string {
  return `${container}:${railBelow}:${hiddenBelow}:${contentMin}`;
}
