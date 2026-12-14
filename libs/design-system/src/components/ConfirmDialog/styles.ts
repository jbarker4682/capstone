import { LAYER } from '../../constants.ts';
import { focusRing } from '../../functions/focus-ring.ts';
import { preferences } from '../../functions/preferences.ts';
import { styleSheet } from '../../functions/style-sheet.ts';
import { vars } from '../../generated/tokens.ts';

const DIALOG = '[data-ds] .ds-dialog';

// Parts follow Nocturne's dialog (title, body, actions with Cancel before the primary action)
export const DIALOG_CSS = styleSheet(
  {
    [`${DIALOG}-backdrop`]: {
      position: 'fixed',
      inset: 0,
      zIndex: LAYER.modal,
      display: 'grid',
      placeItems: 'center',
      padding: vars['space.4'],
      background: `color-mix(in srgb, ${vars['theme.text']} 40%, transparent)`,
    },
    [DIALOG]: {
      display: 'flex',
      flexDirection: 'column',
      gap: vars['space.3'],
      maxWidth: '28rem',
      padding: vars['space.4'],
      border: `${vars['border.width']} solid ${vars['theme.border']}`,
      borderRadius: vars['radius.md'],
      background: vars['theme.surface'],
      color: vars['theme.text'],
      boxShadow: vars['theme.shadow'],
      fontFamily: vars['font.family.sans'],
      outline: 'none',
    },
    [`${DIALOG}-title`]: {
      margin: 0,
      fontSize: vars['font.size.md'],
      fontWeight: vars['font.weight.medium'],
    },
    [`${DIALOG}-body`]: {
      margin: 0,
    },
    [`${DIALOG}-actions`]: {
      display: 'flex',
      justifyContent: 'flex-end',
      gap: vars['space.2'],
    },
  },
  focusRing(DIALOG),
  preferences(DIALOG),
);
