import { styleSheet } from '../../functions/style-sheet.ts';

export const COLUMN_CSS = styleSheet({
  '[data-ds] .ds-column': {
    display: 'flex',
    flexDirection: 'column',
    minWidth: 0,
  },
});
