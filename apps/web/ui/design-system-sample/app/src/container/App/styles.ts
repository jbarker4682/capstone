import type { CSSProperties } from 'react';
import { vars } from 'design-system';
import { MUTED_STYLE } from '../../styles.ts';

export const HEADER_STYLE: CSSProperties = {
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'flex-end',
  justifyContent: 'space-between',
  gap: vars['space.3'],
};

export const HEADING_STYLE: CSSProperties = {
  margin: 0,
};

export const SUBTITLE_STYLE: CSSProperties = {
  ...MUTED_STYLE,
  fontSize: vars['font.size.md'],
};
