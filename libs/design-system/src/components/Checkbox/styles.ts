import { focusRing } from '../../functions/focus-ring.ts';
import { preferences } from '../../functions/preferences.ts';
import { styleSheet } from '../../functions/style-sheet.ts';
import { vars } from '../../generated/tokens.ts';

const CHECKBOX = '[data-ds] .ds-checkbox';

export const CHECKBOX_CSS = styleSheet(
  {
    [CHECKBOX]: {
      display: 'inline-flex',
      alignItems: 'center',
      gap: vars['space.2'],
      fontFamily: vars['font.family.sans'],
      fontSize: vars['font.size.md'],
      color: vars['theme.text'],
      cursor: 'pointer',
    },
    [`${CHECKBOX} .ds-checkbox-box`]: {
      display: 'inline-grid',
      placeItems: 'center',
      boxSizing: 'border-box',
      width: vars['space.4'],
      height: vars['space.4'],
      border: `${vars['border.width']} solid ${vars['theme.border']}`,
      borderRadius: vars['radius.sm'],
      background: vars['theme.surface'],
      color: vars['theme.accent-text'],
      transition: `background-color ${vars['duration.fast']}`,
    },
    [`${CHECKBOX}[data-selected] .ds-checkbox-box, ${CHECKBOX}[data-indeterminate] .ds-checkbox-box`]: {
      background: vars['theme.accent'],
      borderColor: vars['theme.accent'],
    },
    [`${CHECKBOX}[data-disabled]`]: {
      color: vars['theme.text-muted'],
      cursor: 'not-allowed',
    },
    [`${CHECKBOX}[data-focus-visible] .ds-checkbox-box`]: {
      outline: `${vars['focus.width']} solid ${vars['theme.focus']}`,
      outlineOffset: vars['focus.width'],
    },
  },
  focusRing(CHECKBOX),
  preferences(CHECKBOX),
);
