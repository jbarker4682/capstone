import { styleSheet } from '../../functions/style-sheet.ts';
import { vars } from '../../generated/tokens.ts';

const CARD = '[data-ds] .ds-card';

export const CARD_CSS = styleSheet({
  [CARD]: {
    display: 'flex',
    flexDirection: 'column',
    gap: vars['space.2'],
    padding: vars['space.3'],
    border: `${vars['border.width']} solid ${vars['theme.border']}`,
    borderRadius: vars['radius.md'],
    background: vars['theme.surface'],
    color: vars['theme.text'],
    fontFamily: vars['font.family.sans'],
  },
  [`${CARD}-kicker`]: {
    margin: 0,
    fontSize: vars['font.size.sm'],
    letterSpacing: '0.08em',
    textTransform: 'uppercase',
    color: vars['theme.text-muted'],
  },
  [`${CARD}-title`]: {
    margin: 0,
    fontSize: vars['font.size.md'],
    fontWeight: vars['font.weight.medium'],
  },
  [`${CARD}-body`]: {
    display: 'flex',
    flexDirection: 'column',
    gap: vars['space.3'],
  },
  [`${CARD}-meta`]: {
    fontSize: vars['font.size.sm'],
    color: vars['theme.text-muted'],
  },
});
