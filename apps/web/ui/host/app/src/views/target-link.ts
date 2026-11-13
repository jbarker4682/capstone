import { vars } from 'design-system';
import type { CSSProperties } from 'react';

// WCAG 2.2 SC 2.5.8 needs 24px targets; a bare text link is about 19px, and inline-block lets the padding move
// neighbours away instead of overlapping them
export const targetLink: CSSProperties = { display: 'inline-block', paddingBlock: vars['space.1'] };
