import { preferences } from '../../functions/preferences.ts';
import { styleSheet } from '../../functions/style-sheet.ts';
import { vars } from '../../generated/tokens.ts';

const PROGRESS = '[data-ds] .ds-progress';

// The track is a tint of the text colour, not a surface colour, so it shows on the surface and on a raised block alike
export const PROGRESS_CSS = styleSheet(
  {
    [PROGRESS]: {
      display: 'flex',
      flexDirection: 'column',
      gap: vars['space.1'],
      fontFamily: vars['font.family.sans'],
      fontSize: vars['font.size.sm'],
      color: vars['theme.text-muted'],
    },
    [`${PROGRESS}-track`]: {
      position: 'relative',
      overflow: 'hidden',
      height: vars['space.1'],
      borderRadius: vars['radius.full'],
      background: `color-mix(in srgb, ${vars['theme.text']} 12%, transparent)`,
    },
    [`${PROGRESS}-bar`]: {
      position: 'absolute',
      insetBlock: 0,
      width: '40%',
      borderRadius: vars['radius.full'],
      background: vars['theme.accent'],
      animation: 'ds-progress-slide 1.4s ease-in-out infinite',
    },
    '@keyframes ds-progress-slide': {
      from: {
        left: '-40%',
      },
      to: {
        left: '100%',
      },
    },
  },
  preferences(`${PROGRESS}-bar`),
);
