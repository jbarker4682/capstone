import { styleSheet } from './functions/style-sheet.ts';
import { vars } from './generated/tokens.ts';

export const FIELD_CSS = styleSheet({
  '[data-ds] .ds-field': {
    display: 'flex',
    flexDirection: 'column',
    gap: vars['space.2'],
    fontFamily: vars['font.family.sans'],
    fontSize: vars['font.size.md'],
    color: vars['theme.text'],
  },
  '[data-ds] .ds-label': {
    fontWeight: vars['font.weight.medium'],
  },
  '[data-ds] .ds-description': {
    fontSize: vars['font.size.sm'],
    color: vars['theme.text-muted'],
  },
  '[data-ds] .ds-error': {
    fontSize: vars['font.size.sm'],
    color: vars['theme.danger'],
  },
});
