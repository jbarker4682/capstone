import type { CSSProperties } from 'react';
import { vars } from 'design-system';

export const GRID_STYLE: CSSProperties = {
  display: 'grid',
  // Two columns while each gets 22rem, else one; never three, since a column is at least half the row
  gridTemplateColumns: `repeat(auto-fit, minmax(min(100%, max(22rem, calc((100% - ${vars['space.4']}) / 2))), 1fr))`,
  gap: vars['space.4'],
};

export const INLINE_STYLE: CSSProperties = {
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: vars['space.2'],
};

export const FULL_WIDTH_STYLE: CSSProperties = {
  gridColumn: '1 / -1',
};

// The form's height before its chunk arrives, so the samples under it do not move when it renders (layout shift)
export const FORM_SPACE_STYLE: CSSProperties = {
  minHeight: '30rem',
};

export const COLUMN_STYLE: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: vars['space.3'],
};

// The box a bare text area sits in, as the chat's question box draws it
export const RAISED_BOX_STYLE: CSSProperties = {
  padding: vars['space.3'],
  border: `${vars['border.width']} solid ${vars['theme.border']}`,
  borderRadius: `calc(2 * ${vars['radius.md']})`,
  background: vars['theme.surface-raised'],
};

export const LIST_RESET_STYLE: CSSProperties = {
  margin: 0,
};
