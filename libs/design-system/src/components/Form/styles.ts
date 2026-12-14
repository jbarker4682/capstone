import { styleSheet } from '../../functions/style-sheet.ts';
import { vars } from '../../generated/tokens.ts';

export const FORM_CSS = styleSheet({
  '[data-ds] .ds-form': {
    display: 'flex',
    flexDirection: 'column',
    gap: vars['space.4'],
  },
});
