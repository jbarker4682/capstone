import { styleSheet } from '../../functions/style-sheet.ts';
import { vars } from '../../generated/tokens.ts';

export const PAGE_CSS = styleSheet({
  '[data-ds] .ds-page': {
    width: '100%',
    maxWidth: vars['layout.page-width'],
    marginInline: 'auto',
    padding: vars['space.4'],
  },
});
