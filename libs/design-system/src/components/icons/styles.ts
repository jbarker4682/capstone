import { styleSheet } from '../../functions/style-sheet.ts';
import { vars } from '../../generated/tokens.ts';

// Decorative icons as SVG: no text content and hidden from assistive technology, so a component's
// text and accessible name stay exactly its label
export const ICON_CSS = styleSheet({
  '[data-ds] .ds-icon': {
    width: vars['space.4'],
    height: vars['space.4'],
    flex: 'none',
  },
});
