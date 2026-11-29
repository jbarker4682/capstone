import type { CSSProperties } from 'react';
import { vars } from 'design-system';

/** A secondary line of text: the theme's muted colour, a step smaller. */
export const muted: CSSProperties = { margin: 0, color: vars['theme.text-muted'], fontSize: vars['font.size.sm'] };
