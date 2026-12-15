import { styleSheet } from '../../functions/style-sheet.ts';

export const STACK_CSS = styleSheet({
  '[data-ds] .ds-stack': {
    display: 'flex',
    flexDirection: 'column',
    minWidth: 0,
  },
});
