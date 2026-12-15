import { focusRing } from '../../functions/focus-ring.ts';
import { preferences } from '../../functions/preferences.ts';
import { styleSheet } from '../../functions/style-sheet.ts';
import { vars } from '../../generated/tokens.ts';

const INPUT = '[data-ds] .ds-input';

export const TEXT_FIELD_CSS = styleSheet(
  {
    [INPUT]: {
      font: 'inherit',
      padding: vars['space.2'],
      border: `${vars['border.width']} solid ${vars['theme.border']}`,
      borderRadius: vars['radius.md'],
      background: vars['theme.surface'],
      color: vars['theme.text'],
    },
    [`${INPUT}[data-invalid]`]: {
      borderColor: vars['theme.danger'],
    },
    [`${INPUT}[data-disabled]`]: {
      borderColor: vars['theme.disabled'],
      background: vars['theme.surface-raised'],
    },
  },
  focusRing(INPUT),
  preferences(INPUT),
);
