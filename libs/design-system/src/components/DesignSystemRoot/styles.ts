import { styleSheet } from '../../functions/style-sheet.ts';
import { vars } from '../../generated/tokens.ts';
import { FULL_HEIGHT } from './constants.ts';

// The micro-frontend paints its own area in its theme, so a dark root on a light shell stays legible. The reset stays
// inside the root's scope, so one micro-frontend never restyles another
export const ROOT_CSS = styleSheet({
  '[data-ds]': {
    background: vars['theme.surface'],
    color: vars['theme.text'],
    fontFamily: vars['font.family.sans'],
    lineHeight: 1.5,
  },
  '[data-ds], [data-ds] *, [data-ds] *::before, [data-ds] *::after': {
    boxSizing: 'border-box',
  },
  '[data-ds] a': {
    color: vars['theme.accent'],
    textUnderlineOffset: '0.15em',
  },
  [`@media ${FULL_HEIGHT}`]: {
    '[data-ds][data-ds-fill]': {
      flex: 1,
      minHeight: 0,
      display: 'flex',
      flexDirection: 'column',
    },
  },
});

// The one global rule: only the page's outermost root (the host) owns the body. On a large enough window it is
// exactly the window's height, a column whose areas scroll on their own; below that it grows and the page scrolls
export const DOCUMENT_CSS = styleSheet({
  body: {
    margin: 0,
  },
  '[data-ds][data-ds-page]': {
    minHeight: '100dvh',
  },
  [`@media ${FULL_HEIGHT}`]: {
    '[data-ds][data-ds-page]': {
      height: '100dvh',
      display: 'flex',
      flexDirection: 'column',
    },
  },
});
