import { vars } from 'design-system';
import type { CSSProperties, ReactNode } from 'react';

/**
 * A text response's raised block, for words that are not a box of their own (a failure's Alert is one): the progress
 * line, or the stale-data notice with Refresh. Anything wider than the block scrolls inside it.
 */
export const TEXT_BLOCK: CSSProperties = {
  minWidth: 0,
  overflow: 'auto',
  padding: vars['space.3'],
  borderRadius: vars['radius.md'],
  background: vars['theme.surface-raised'],
};

// The offset pattern: at the column's start and at most 85% of its width, so only an answer's A2UI components take
// the column's full width; long words wrap rather than widen the column
const offset: CSSProperties = { alignSelf: 'flex-start', maxWidth: '85%', minWidth: 0, overflowWrap: 'anywhere' };

/**
 * The one place a text response is laid out: any part of a turn made of words rather than components, the page's own
 * (the progress line, the stale-data notice, a failure) or the agent's own reply when it has no A2UI component.
 */
export function TextResponse({ children }: { children: ReactNode }) {
  return <div style={offset}>{children}</div>;
}
