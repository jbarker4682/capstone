import { LAYER } from '../../constants.ts';
import { focusRing } from '../../functions/focus-ring.ts';
import { preferences } from '../../functions/preferences.ts';
import { styleSheet } from '../../functions/style-sheet.ts';
import { vars } from '../../generated/tokens.ts';

const TABLE = '[data-ds] .ds-table';

// The table scrolls inside its own area, on the surface wherever it sits (a raised answer block too), so its rows keep
// their contrast pairs. The header row sticks to the area's top: separate borders, since a collapsed border is the
// table's and scrolls away from a sticky header; a scroll padding the header's height (its padding, line and border;
// 1lh at the area's size is a little more than its small text needs), so a row focused by arrowing up stops below it
// (WCAG 2.4.11); and at least 12rem, so a 400% zoom keeps room for a few rows (WCAG 1.4.10). Focus rings are drawn
// inside rows, cells and headers, so the area's edges do not clip them. Headers and `nowrap` values keep to one line,
// so a long text column wraps instead of crushing them, and the area scrolls sideways once the one-line columns alone
// are wider than it. The details panel shows only for a selected row: beside the table it is as tall as the table's
// column, up to the scroll area's own cap, and scrolls inside that
export const TABLE_CSS = styleSheet(
  {
    [TABLE]: {
      width: '100%',
      borderCollapse: 'separate',
      borderSpacing: 0,
      fontFamily: vars['font.family.sans'],
      fontSize: vars['font.size.md'],
      color: vars['theme.text'],
    },
    [`${TABLE}-title`]: {
      fontFamily: vars['font.family.sans'],
      fontWeight: vars['font.weight.medium'],
      color: vars['theme.text'],
      marginBottom: vars['space.2'],
    },
    [`${TABLE}-filter`]: {
      marginBottom: vars['space.2'],
    },
    [`${TABLE}-scroll`]: {
      overflow: 'auto',
      maxHeight: 'max(12rem, 60dvh)',
      scrollPaddingTop: `calc(1lh + 2 * ${vars['space.2']} + ${vars['border.width']})`,
      background: vars['theme.surface'],
      border: `${vars['border.width']} solid ${vars['theme.border']}`,
      borderRadius: vars['radius.md'],
    },
    [`${TABLE}-header`]: {
      position: 'sticky',
      top: 0,
      zIndex: LAYER.inPage,
      background: vars['theme.surface'],
      textAlign: 'start',
      padding: vars['space.2'],
      fontSize: vars['font.size.sm'],
      fontWeight: vars['font.weight.medium'],
      letterSpacing: '0.08em',
      textTransform: 'uppercase',
      whiteSpace: 'nowrap',
      color: vars['theme.text-muted'],
      borderBottom: `${vars['border.width']} solid ${vars['theme.border']}`,
    },
    [`${TABLE}-header[data-allows-sorting]`]: {
      cursor: 'pointer',
    },
    [`${TABLE}-sort`]: {
      marginInlineStart: vars['space.1'],
    },
    [`${TABLE}-cell`]: {
      padding: vars['space.2'],
      borderBottom: `${vars['border.width']} solid ${vars['theme.border']}`,
    },
    [`${TABLE}-cell[data-nowrap]`]: {
      whiteSpace: 'nowrap',
    },
    [`${TABLE}-row:last-child .ds-table-cell`]: {
      borderBottom: 0,
    },
    [`${TABLE}-row[data-hovered]`]: {
      background: `color-mix(in srgb, ${vars['theme.text']} 4%, transparent)`,
    },
    [`${TABLE}-row[data-selected]`]: {
      background: `color-mix(in srgb, ${vars['theme.accent']} 12%, transparent)`,
      fontWeight: vars['font.weight.medium'],
    },
    [`${TABLE}-layout`]: {
      display: 'flex',
      flexWrap: 'wrap',
      alignItems: 'stretch',
      gap: vars['space.4'],
    },
    [`${TABLE}-main`]: {
      flex: '1 1 32rem',
      minWidth: 0,
    },
    [`${TABLE}-details`]: {
      flex: '0 1 22rem',
      minWidth: 0,
      maxHeight: 'max(12rem, 60dvh)',
      overflowY: 'auto',
      padding: vars['space.3'],
      border: `${vars['border.width']} solid ${vars['theme.border']}`,
      borderRadius: vars['radius.md'],
      background: vars['theme.surface'],
      fontFamily: vars['font.family.sans'],
      fontSize: vars['font.size.sm'],
      color: vars['theme.text'],
    },
    '@media (forced-colors: active)': {
      [`${TABLE}-row[data-selected]`]: {
        background: 'Highlight',
        color: 'HighlightText',
      },
    },
    [`${TABLE}-header[data-numeric], ${TABLE}-cell[data-numeric]`]: {
      textAlign: 'end',
      fontVariantNumeric: 'tabular-nums',
    },
    [`${TABLE}-empty`]: {
      padding: vars['space.3'],
      color: vars['theme.text-muted'],
    },
    [`${TABLE}-pager`]: {
      display: 'flex',
      alignItems: 'center',
      gap: vars['space.2'],
      marginTop: vars['space.2'],
      fontFamily: vars['font.family.sans'],
      fontSize: vars['font.size.sm'],
      color: vars['theme.text-muted'],
    },
  },
  focusRing(`${TABLE}-row`),
  focusRing(`${TABLE}-cell`),
  focusRing(`${TABLE}-header`),
  {
    [`${TABLE}-row[data-focus-visible], ${TABLE}-cell[data-focus-visible], ${TABLE}-header[data-focus-visible]`]: {
      outlineOffset: `calc(-1 * ${vars['focus.width']})`,
    },
  },
  preferences(`${TABLE}-row`),
  preferences(`${TABLE}-header`),
);
