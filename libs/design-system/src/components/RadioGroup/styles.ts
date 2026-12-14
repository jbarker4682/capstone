import { focusRing } from '../../functions/focus-ring.ts';
import { preferences } from '../../functions/preferences.ts';
import { styleSheet } from '../../functions/style-sheet.ts';
import { vars } from '../../generated/tokens.ts';

const RADIO = '[data-ds] .ds-radio';

export const RADIO_GROUP_CSS = styleSheet(
  {
    '[data-ds] .ds-radio-group[data-orientation="horizontal"] .ds-radio-options': {
      flexDirection: 'row',
    },
    '[data-ds] .ds-radio-options': {
      display: 'flex',
      flexDirection: 'column',
      gap: vars['space.2'],
    },
    [RADIO]: {
      display: 'inline-flex',
      alignItems: 'center',
      gap: vars['space.2'],
      cursor: 'pointer',
    },
    [`${RADIO}::before`]: {
      content: "''",
      width: vars['space.4'],
      height: vars['space.4'],
      boxSizing: 'border-box',
      border: `${vars['border.width']} solid ${vars['theme.border']}`,
      borderRadius: vars['radius.full'],
      background: vars['theme.surface'],
      transition: `border-width ${vars['duration.fast']}`,
    },
    [`${RADIO}[data-selected]::before`]: {
      border: `${vars['space.1']} solid ${vars['theme.accent']}`,
    },
    [`${RADIO}[data-disabled]`]: {
      color: vars['theme.text-muted'],
      cursor: 'not-allowed',
    },
    [`${RADIO}[data-focus-visible]::before`]: {
      outline: `${vars['focus.width']} solid ${vars['theme.focus']}`,
      outlineOffset: vars['focus.width'],
    },
  },
  focusRing(RADIO),
  preferences(RADIO),
);
