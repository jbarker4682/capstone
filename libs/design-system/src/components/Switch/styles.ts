import { focusRing } from '../../functions/focus-ring.ts';
import { preferences } from '../../functions/preferences.ts';
import { styleSheet } from '../../functions/style-sheet.ts';
import { vars } from '../../generated/tokens.ts';

const CONTROL = '[data-ds] .ds-switch';

export const SWITCH_CSS = styleSheet(
  {
    [CONTROL]: {
      display: 'inline-flex',
      alignItems: 'center',
      gap: vars['space.2'],
      fontFamily: vars['font.family.sans'],
      fontSize: vars['font.size.md'],
      color: vars['theme.text'],
      cursor: 'pointer',
    },
    [`${CONTROL} .ds-switch-track`]: {
      display: 'inline-flex',
      alignItems: 'center',
      boxSizing: 'border-box',
      width: `calc(${vars['space.4']} * 2 + ${vars['space.1']})`,
      height: `calc(${vars['space.4']} + ${vars['space.1']})`,
      padding: `calc(${vars['space.1']} / 2)`,
      border: `${vars['border.width']} solid ${vars['theme.border']}`,
      borderRadius: vars['radius.full'],
      background: vars['theme.surface-raised'],
      transition: `background-color ${vars['duration.fast']}`,
    },
    [`${CONTROL} .ds-switch-thumb`]: {
      width: vars['space.3'],
      height: vars['space.3'],
      borderRadius: vars['radius.full'],
      background: vars['theme.text-muted'],
      transition: `transform ${vars['duration.fast']}`,
    },
    [`${CONTROL}[data-selected] .ds-switch-track`]: {
      background: vars['theme.accent'],
      borderColor: vars['theme.accent'],
    },
    [`${CONTROL}[data-selected] .ds-switch-thumb`]: {
      background: vars['theme.accent-text'],
      transform: `translateX(${vars['space.4']})`,
    },
    [`${CONTROL}[data-disabled]`]: {
      color: vars['theme.text-muted'],
      cursor: 'not-allowed',
    },
    [`${CONTROL}[data-focus-visible] .ds-switch-track`]: {
      outline: `${vars['focus.width']} solid ${vars['theme.focus']}`,
      outlineOffset: vars['focus.width'],
    },
  },
  focusRing(CONTROL),
  preferences(CONTROL),
);
