import { option as capstone } from './generated/systems/capstone.ts';
import { option as template } from './generated/systems/template.ts';
import type { DesignSystemOption } from './system-option.ts';

// The option registry (the composition module): the one module that names the design-system options (ADR 0081,
// ADR 0092). Adding an option is a tokens/<key>/ folder and one line here
export const designSystems = { capstone, template } satisfies Record<string, DesignSystemOption>;

export type DesignSystemKey = keyof typeof designSystems;

/** Shown before any choice is known, and wherever a root is pinned to ours (the host's sign-in failure screens). */
export const defaultDesignSystem: DesignSystemKey = 'capstone';

export function isDesignSystemKey(value: unknown): value is DesignSystemKey {
  return typeof value === 'string' && Object.hasOwn(designSystems, value);
}
