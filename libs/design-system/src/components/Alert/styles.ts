import { styleSheet } from '../../functions/style-sheet.ts';
import { vars } from '../../generated/tokens.ts';

const ALERT = '[data-ds] .ds-alert';

// Nocturne has no status colours, so tone uses existing tokens; the icon and a hidden tone word carry the meaning,
// never colour alone (WCAG 1.4.1). The hidden word uses the usual visually-hidden recipe; its 1px box is written in rem
// because the source rules ban px values
export const ALERT_CSS = styleSheet({
  [ALERT]: {
    display: 'flex',
    alignItems: 'flex-start',
    gap: vars['space.2'],
    padding: vars['space.3'],
    border: `${vars['border.width']} solid ${vars['theme.border']}`,
    borderInlineStartWidth: vars['space.1'],
    borderRadius: vars['radius.md'],
    background: vars['theme.surface-raised'],
    color: vars['theme.text'],
    fontFamily: vars['font.family.sans'],
  },
  [`${ALERT}--info`]: {
    borderInlineStartColor: vars['theme.accent'],
  },
  [`${ALERT}--warning`]: {
    borderInlineStartColor: vars['theme.text'],
  },
  [`${ALERT}--error`]: {
    borderInlineStartColor: vars['theme.danger'],
  },
  [`${ALERT}--error .ds-icon`]: {
    color: vars['theme.danger'],
  },
  [`${ALERT}-message`]: {
    display: 'flex',
    flex: 1,
    alignItems: 'flex-start',
    gap: vars['space.2'],
  },
  '[data-ds] .ds-visually-hidden': {
    position: 'absolute',
    width: '0.0625rem',
    height: '0.0625rem',
    overflow: 'hidden',
    clipPath: 'inset(50%)',
    whiteSpace: 'nowrap',
  },
});
