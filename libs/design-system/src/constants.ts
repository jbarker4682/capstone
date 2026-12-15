import { option as capstone } from './generated/systems/capstone.ts';
import { option as template } from './generated/systems/template.ts';

import type { Sheet } from './types.ts';

export const STYLE_SHEETS_MAP = new Map<string, Sheet>();

// The option registry (the composition module): the one module that names the design-system options (ADR 0081,
// ADR 0092). Adding an option is a tokens/<key>/ folder and one line here
export const DESIGN_SYSTEMS = { capstone, template } as const;

/** Shown before any choice is known, and wherever a root is pinned to ours (the host's sign-in failure screens). */
export const DEFAULT_DESIGN_SYSTEM: keyof typeof DESIGN_SYSTEMS = 'capstone';

/**
 * Kept per browser, not per person (owner, 2026-11-25): the picker shows only after sign-in, the choice outlives it.
 * The library owns it so any page can show the picker (#325: the Design system page does) while the host applies it.
 */
export const DESIGN_SYSTEM_STORAGE_KEY = 'capstone.design-system';

/**
 * The page's design-system choice, on `<html>`: the host sets it and every micro-frontend's root follows it. An
 * attribute rather than a mount setting, so it needs no federation contract change, switches without a remount, and
 * a root on an older library version that lacks the option falls back to its default (ADR 0092).
 */
export const PAGE_DESIGN_SYSTEM_ATTRIBUTE = 'data-ds-system';

// Stacking order: a part that overlaps its neighbours in the page (a table's sticky header, a panel's resize edge)
// sits one layer up; a modal's backdrop sits above those, so an open dialog or drawer covers them
export const LAYER = { inPage: 1, modal: 2 } as const;

// One scope per module instance (one per micro-frontend bundle): two bundles, even of different
// design-system versions, never share selectors or style elements
export const INSTANCE = crypto.randomUUID().slice(0, 8);

export const SCOPE = `[data-ds="${INSTANCE}"]`;

export const SCOPE_ATTR = { 'data-ds': INSTANCE } as const;
