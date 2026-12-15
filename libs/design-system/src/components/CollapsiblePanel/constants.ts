import { vars } from '../../generated/tokens.ts';

// The closed panel's rail (4rem), the open panel's width without a resize edge, and one arrow-key step
export const RAIL_REM = 4;
export const OPEN_REM = 17.5;
export const KEY_STEP_REM = 1;

// The resize edge's grab zone overlaps the panel by 0.25rem and the content by 1.25rem; its 2px line sits on the
// panel's border, so the line is where the border is and the content starts right at the border
export const EDGE_REM = { over: 0.25, past: 1.25 } as const;

// The backdrop left beside the drawer: a touch target's width (44px), to tap it closed
export const DRAWER_GAP_REM = 2.75;

// The CSS default size of one rem, used until the browser's own is measured (a server render has no browser to ask)
export const DEFAULT_REM_PIXELS = 16;

// Scoped CSS selectors shared between the static sheet and the generated per-tier rules
export const PANEL_SELECTOR = '[data-ds] .ds-collapsible';
export const SEPARATOR_SELECTOR = '[data-ds] .ds-collapsible-separator';
export const DRAWER_RAIL_SELECTOR = '[data-ds] .ds-collapsible-drawer-rail';
export const DRAWER_SELECTOR = '[data-ds] .ds-collapsible-drawer';

/**
 * The bar's height, its bottom border included: a 44px control with `space.3` above and below.
 * A header beside the panel takes this height too, so the two bottom borders form one line.
 */
export const BAR_HEIGHT = `calc(2.75rem + 2 * ${vars['space.3']})`;
