import type { CSSProperties } from 'react';

/**
 * The chat area's one centred column (the owner's Chat v2 design, 2026-11-27): the welcome, the answers and the
 * docked question box share its width; a wider table scrolls sideways inside it.
 */
export const CHAT_COLUMN: CSSProperties = { width: '100%', maxWidth: '47.5rem', marginInline: 'auto' };

/**
 * The history panel's widths: 220px to 528px, 344px at first (the owner's layout rules, 2026-11-28: its top bar holds
 * the toggle and New Chat on one line), as rem so they follow the reader's font size.
 */
export const HISTORY_PANEL = { min: '13.75rem', max: '33rem', initial: '21.5rem' };
