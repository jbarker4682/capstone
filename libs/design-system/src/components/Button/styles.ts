import { focusRing } from '../../functions/focus-ring.ts';
import { preferences } from '../../functions/preferences.ts';
import { styleSheet } from '../../functions/style-sheet.ts';
import { vars } from '../../generated/tokens.ts';

const BUTTON = '[data-ds] .ds-button';

// A flex row centres an icon with its text and spaces them by a token, not by a typed space; every button is at least
// 44px tall, the target size every control here keeps (WCAG 2.5.5)
export const BUTTON_CSS = styleSheet(
  {
    [BUTTON]: {
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: vars['space.2'],
      minHeight: '2.75rem',
      lineHeight: 1.5,
      fontFamily: vars['font.family.sans'],
      fontSize: vars['font.size.md'],
      fontWeight: vars['font.weight.medium'],
      padding: `${vars['space.2']} ${vars['space.4']}`,
      borderRadius: vars['radius.md'],
      border: `${vars['border.width']} solid ${vars['theme.accent']}`,
      cursor: 'pointer',
    },
    [`${BUTTON}--icon`]: {
      width: '2.75rem',
      height: '2.75rem',
      padding: 0,
    },
    [`${BUTTON}--primary`]: {
      background: vars['theme.accent'],
      color: vars['theme.accent-text'],
    },
    [`${BUTTON}--secondary`]: {
      background: vars['theme.surface'],
      color: vars['theme.accent'],
    },
    [`${BUTTON}[data-disabled]`]: {
      background: vars['theme.surface-raised'],
      color: vars['theme.text-muted'],
      borderColor: vars['theme.disabled'],
      cursor: 'not-allowed',
    },
  },
  focusRing(BUTTON),
  preferences(BUTTON),
);
