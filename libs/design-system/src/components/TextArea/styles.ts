import { focusRing } from '../../functions/focus-ring.ts';
import { preferences } from '../../functions/preferences.ts';
import { styleSheet } from '../../functions/style-sheet.ts';
import { vars } from '../../generated/tokens.ts';

const TEXT_AREA = '[data-ds] .ds-textarea';
const BARE_FIELD = '[data-ds] .ds-field.ds-field--bare';

// One line at first, then as tall as its text up to its rows (--ds-textarea-rows lines plus its padding and border),
// then the text scrolls inside it. The bare rules outrank the state rules, so a bare text area stays bare when disabled.
// The placeholder is drawn at full opacity in the muted colour, which keeps 4.5:1 on the surface and on a raised
// container (WCAG 1.4.3), where browsers' default placeholders are fainter
export const TEXT_AREA_CSS = styleSheet(
  {
    [TEXT_AREA]: {
      font: 'inherit',
      padding: vars['space.2'],
      border: `${vars['border.width']} solid ${vars['theme.border']}`,
      borderRadius: vars['radius.md'],
      background: vars['theme.surface'],
      color: vars['theme.text'],
      resize: 'none',
      overflowY: 'auto',
      maxHeight: `calc(var(--ds-textarea-rows) * 1lh + 2 * ${vars['space.2']} + 2 * ${vars['border.width']})`,
    },
    [`${TEXT_AREA}::placeholder`]: {
      color: vars['theme.text-muted'],
      opacity: 1,
    },
    [`${TEXT_AREA}[data-invalid]`]: {
      borderColor: vars['theme.danger'],
    },
    [`${TEXT_AREA}[data-disabled]`]: {
      borderColor: vars['theme.disabled'],
      background: vars['theme.surface-raised'],
    },
    [BARE_FIELD]: {
      gap: vars['space.3'],
    },
    [`${BARE_FIELD} .ds-textarea`]: {
      padding: `${vars['space.2']} ${vars['space.3']}`,
      border: 0,
      background: 'transparent',
      maxHeight: `calc(var(--ds-textarea-rows) * 1lh + 2 * ${vars['space.2']})`,
    },
  },
  focusRing(TEXT_AREA),
  preferences(TEXT_AREA),
);
