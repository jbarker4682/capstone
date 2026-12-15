import { focusRing } from '../../functions/focus-ring.ts';
import { preferences } from '../../functions/preferences.ts';
import { styleSheet } from '../../functions/style-sheet.ts';
import { vars } from '../../generated/tokens.ts';

const TRIGGER = '[data-ds] .ds-menu-trigger';
const ITEM = '[data-ds] .ds-menu-item';

// react-aria gives the trigger aria-haspopup and aria-expanded, moves focus into the menu on open (arrow keys move
// between items, Escape closes), and returns focus to the trigger on close. The trigger's focus ring is drawn inside
// it: a page can put the trigger flush with the window's edge (the host's name menu), which would clip a ring outside
export const MENU_BUTTON_CSS = styleSheet(
  {
    [TRIGGER]: {
      display: 'inline-flex',
      alignItems: 'center',
      gap: vars['space.2'],
      minHeight: '2.75rem',
      paddingInline: vars['space.3'],
      font: 'inherit',
      border: `${vars['border.width']} solid transparent`,
      borderRadius: vars['radius.md'],
      background: 'transparent',
      color: vars['theme.text'],
      cursor: 'pointer',
    },
    [`${TRIGGER}[data-hovered], ${TRIGGER}[data-pressed]`]: {
      background: `color-mix(in srgb, ${vars['theme.text']} 7%, transparent)`,
    },
    '[data-ds] .ds-menu-popover': {
      minWidth: 'max(var(--trigger-width), 13.75rem)',
      background: vars['theme.surface'],
      color: vars['theme.text'],
      border: `${vars['border.width']} solid ${vars['theme.border']}`,
      borderRadius: vars['radius.md'],
      boxShadow: vars['theme.shadow'],
      fontFamily: vars['font.family.sans'],
    },
    '[data-ds] .ds-menu': {
      padding: vars['space.1'],
      outline: 'none',
    },
    '[data-ds] .ds-menu-heading': {
      padding: vars['space.2'],
      fontSize: vars['font.size.sm'],
      color: vars['theme.text-muted'],
    },
    [ITEM]: {
      display: 'flex',
      alignItems: 'center',
      minHeight: '2.75rem',
      paddingInline: vars['space.2'],
      borderRadius: vars['radius.sm'],
      cursor: 'pointer',
      outline: 'none',
    },
    [`${ITEM}[data-focused]`]: {
      background: vars['theme.accent'],
      color: vars['theme.accent-text'],
    },
    '[data-ds] .ds-menu-check': {
      display: 'inline-flex',
      flex: 'none',
      width: vars['space.4'],
      marginInlineEnd: vars['space.2'],
    },
  },
  focusRing(TRIGGER),
  {
    [`${TRIGGER}[data-focus-visible]`]: {
      outlineOffset: `calc(-1 * ${vars['focus.width']})`,
    },
  },
  preferences(TRIGGER),
  preferences(ITEM),
);
