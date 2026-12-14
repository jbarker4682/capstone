import { focusRing } from '../../functions/focus-ring.ts';
import { preferences } from '../../functions/preferences.ts';
import { styleSheet } from '../../functions/style-sheet.ts';
import { vars } from '../../generated/tokens.ts';

const TRIGGER = '[data-ds] .ds-select-trigger';
const OPTION = '[data-ds] .ds-option';

export const SELECT_CSS = styleSheet(
  {
    [TRIGGER]: {
      display: 'flex',
      justifyContent: 'space-between',
      gap: vars['space.2'],
      font: 'inherit',
      padding: vars['space.2'],
      border: `${vars['border.width']} solid ${vars['theme.border']}`,
      borderRadius: vars['radius.md'],
      background: vars['theme.surface'],
      color: vars['theme.text'],
      cursor: 'pointer',
    },
    [`${TRIGGER}[data-disabled]`]: {
      borderColor: vars['theme.disabled'],
      cursor: 'not-allowed',
    },
    '[data-ds] .ds-popover': {
      minWidth: 'var(--trigger-width)',
      background: vars['theme.surface'],
      color: vars['theme.text'],
      border: `${vars['border.width']} solid ${vars['theme.border']}`,
      borderRadius: vars['radius.md'],
      boxShadow: vars['theme.shadow'],
      fontFamily: vars['font.family.sans'],
    },
    '[data-ds] .ds-listbox': {
      padding: vars['space.1'],
      outline: 'none',
    },
    [OPTION]: {
      padding: vars['space.2'],
      borderRadius: vars['radius.sm'],
      cursor: 'pointer',
    },
    [`${OPTION}[data-focused], ${OPTION}[data-selected]`]: {
      background: vars['theme.accent'],
      color: vars['theme.accent-text'],
    },
  },
  focusRing(TRIGGER),
  focusRing(OPTION),
  preferences(TRIGGER),
  preferences(OPTION),
);
