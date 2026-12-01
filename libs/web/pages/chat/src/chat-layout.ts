import type { CollapsiblePanelTiers } from 'design-system';

// The chat page's lengths, in rem so they follow the reader's font size, named so the minimums and maximums visibly
// add up (the owner's responsive layout, Batch 1 #353, 2026-11-30). Each threshold is computed from them, so changing
// one number keeps the sums right

/** The chat column (the welcome, the answers and the question box): at most 75rem (the owner, Q3), at least 30rem beside the panel or its rail. */
export const COLUMN_REM = { max: 75, min: 30 };

/** The space either side of the column: at least 3rem (48px) beside the panel or its rail, 1rem without them. */
export const GUTTER_REM = { desktop: 3, mobile: 1 };

/** The history panel's widths: 220px to 528px, 344px at first (the owner's layout rules, 2026-11-28). */
export const HISTORY_PANEL_REM = { min: 13.75, initial: 21.5, max: 33 };

/** The closed panel's rail: the design system's `CollapsiblePanel` draws it this wide. */
const RAIL_REM = 4;

/** The chat pane's narrowest beside the panel or its rail: the column's minimum and the space either side. */
export const CHAT_PANE_MIN_REM = COLUMN_REM.min + 2 * GUTTER_REM.desktop;

/** From this page row width up the panel opens beside the chat (at its first width), as the user left it. */
export const TOP_TIER_FROM_REM = HISTORY_PANEL_REM.initial + CHAT_PANE_MIN_REM;

/**
 * From this page row width up only the panel's rail fits beside the chat; below it the page opens the history from a
 * button of its own. It is the design system's full-height width too (`fullHeight`), so the two switch together.
 */
export const RAIL_TIER_FROM_REM = RAIL_REM + CHAT_PANE_MIN_REM;

/** A window less high than this never fills the screen (the design system's `fullHeight`), so it takes the tier without the panel. */
export const SHORT_WINDOW_REM = 30;

/** The CSS container name of the page row, the history panel and the chat pane, which the tiers measure. */
export const PAGE_ROW = 'chat-page-row';

/** The history panel's tiers, by the page row's width. */
export const HISTORY_TIERS: CollapsiblePanelTiers = {
  container: PAGE_ROW,
  railBelow: TOP_TIER_FROM_REM,
  hiddenBelow: RAIL_TIER_FROM_REM,
  contentMin: CHAT_PANE_MIN_REM,
};

const rem = (length: number) => `${length}rem`;

/** The history panel's widths as `CollapsiblePanel`'s `resizable` takes them. */
export const HISTORY_PANEL = { min: rem(HISTORY_PANEL_REM.min), max: rem(HISTORY_PANEL_REM.max), initial: rem(HISTORY_PANEL_REM.initial) };
