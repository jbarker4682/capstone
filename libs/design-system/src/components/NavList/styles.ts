import { focusRing } from '../../functions/focus-ring.ts';
import { preferences } from '../../functions/preferences.ts';
import { styleSheet } from '../../functions/style-sheet.ts';
import { vars } from '../../generated/tokens.ts';
import { FULL_HEIGHT } from '../DesignSystemRoot/constants.ts';

const NAV_LIST = '[data-ds] .ds-nav-list';

// Links use react-aria's Link; a page routes them on the client with onNavigate. The current item takes the accent,
// as in Nocturne's navigation. A vertical item is its own raised block, at least 44px tall; the current one has an
// accent border and tint (the selected table row's 12%) and a medium weight, so it is not shown by colour alone
// (WCAG 1.4.1), and keeps its tint while hovered. On a full-height window a vertical item keeps to one line, cut with an
// ellipsis (its label's title shows the full text on hover, and the link's accessible name is the full text); on a
// smaller one it wraps, so the whole label stays readable at 400% zoom. A described item is a grid: the link, its
// description under it, and the action beside both. The description sits outside the link, so the link's visible text
// is exactly its name (WCAG 2.5.3, axe label-content-name-mismatch), but the link's ::after covers the whole item under
// its content and the description lets the pointer through, so the whole item is the link's target, and its focus ring
// rings the whole item. The muted description takes the item's text colour on a tinted (hovered or current) item, where
// muted text falls under 4.5:1 (WCAG 1.4.3)
export const NAV_LIST_CSS = styleSheet(
  {
    [NAV_LIST]: {
      fontFamily: vars['font.family.sans'],
      fontSize: vars['font.size.md'],
      color: vars['theme.text'],
    },
    [`${NAV_LIST}-items`]: {
      listStyle: 'none',
      margin: 0,
      padding: 0,
      display: 'flex',
      flexDirection: 'column',
      gap: vars['space.1'],
    },
    [`${NAV_LIST}-item`]: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: vars['space.2'],
    },
    [`${NAV_LIST}-link`]: {
      flex: 1,
      padding: vars['space.2'],
      borderRadius: vars['radius.sm'],
      color: 'inherit',
      textDecoration: 'none',
    },
    [`${NAV_LIST}-link[aria-current='page']`]: {
      color: vars['theme.accent'],
      fontWeight: vars['font.weight.medium'],
      textDecoration: 'underline',
    },
    [`${NAV_LIST}-item[data-described]`]: {
      display: 'grid',
      gridTemplateColumns: 'minmax(0, 1fr)',
      rowGap: 0,
      position: 'relative',
      isolation: 'isolate',
    },
    [`${NAV_LIST}-item[data-described] .ds-nav-list-link`]: {
      gridColumn: 1,
      gridRow: 1,
      minHeight: 0,
      paddingBlockEnd: 0,
    },
    [`${NAV_LIST}-item[data-described] .ds-nav-list-link::after`]: {
      content: "''",
      position: 'absolute',
      inset: 0,
      zIndex: -1,
      borderRadius: vars['radius.md'],
    },
    [`${NAV_LIST}-item[data-described] > :not(.ds-nav-list-link, .ds-nav-list-description)`]: {
      gridColumn: 2,
      gridRow: '1 / span 2',
      alignSelf: 'center',
    },
    [`${NAV_LIST}-description`]: {
      gridColumn: 1,
      gridRow: 2,
      padding: `0 ${vars['space.3']} ${vars['space.2']}`,
      fontSize: vars['font.size.sm'],
      fontWeight: vars['font.weight.regular'],
      color: vars['theme.text-muted'],
      pointerEvents: 'none',
    },
    [`${NAV_LIST}-item:hover .ds-nav-list-description, ${NAV_LIST}-item[data-current] .ds-nav-list-description, ${NAV_LIST}-link[data-hovered] ~ .ds-nav-list-description`]:
      {
        color: 'inherit',
      },
    [`${NAV_LIST}--vertical .ds-nav-list-items`]: {
      gap: vars['space.3'],
    },
    [`${NAV_LIST}--vertical .ds-nav-list-item`]: {
      background: vars['theme.surface-raised'],
      border: `${vars['border.width']} solid transparent`,
      borderRadius: vars['radius.md'],
    },
    [`${NAV_LIST}--vertical .ds-nav-list-item:not([data-current]):hover`]: {
      background: `color-mix(in srgb, ${vars['theme.text']} 7%, ${vars['theme.surface-raised']})`,
    },
    [`${NAV_LIST}--vertical .ds-nav-list-item[data-current]`]: {
      borderColor: vars['theme.accent'],
      background: `color-mix(in srgb, ${vars['theme.accent']} 12%, ${vars['theme.surface-raised']})`,
    },
    [`${NAV_LIST}--vertical .ds-nav-list-link`]: {
      display: 'flex',
      alignItems: 'center',
      minHeight: '2.75rem',
      padding: `${vars['space.2']} ${vars['space.3']}`,
      textAlign: 'start',
    },
    [`${NAV_LIST}--vertical .ds-nav-list-link[aria-current='page']`]: {
      color: vars['theme.text'],
      textDecoration: 'none',
    },
    [`${NAV_LIST}--horizontal .ds-nav-list-link[data-hovered]`]: {
      background: `color-mix(in srgb, ${vars['theme.text']} 7%, transparent)`,
    },
    [`${NAV_LIST}--horizontal .ds-nav-list-items`]: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: vars['space.1'],
    },
    [`${NAV_LIST}--horizontal .ds-nav-list-link`]: {
      flex: 'none',
      display: 'inline-flex',
      alignItems: 'center',
      minHeight: '2.75rem',
      paddingInline: vars['space.3'],
      borderRadius: 0,
      borderBottom: `calc(2 * ${vars['border.width']}) solid transparent`,
    },
    [`${NAV_LIST}--horizontal .ds-nav-list-link[aria-current='page']`]: {
      textDecoration: 'none',
      borderBottomColor: vars['theme.accent'],
    },
    [`${NAV_LIST}-action`]: {
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      flex: 'none',
      width: '2.75rem',
      height: '2.75rem',
      padding: 0,
      border: 'none',
      borderRadius: vars['radius.sm'],
      background: 'transparent',
      color: vars['theme.text-muted'],
      cursor: 'pointer',
    },
    [`${NAV_LIST}-action[data-hovered]`]: {
      background: `color-mix(in srgb, ${vars['theme.text']} 7%, transparent)`,
      color: vars['theme.text'],
    },
    [`${NAV_LIST}-action[data-disabled]`]: {
      color: vars['theme.disabled'],
      cursor: 'not-allowed',
    },
    [`@media ${FULL_HEIGHT}`]: {
      [`${NAV_LIST}--vertical .ds-nav-list-link`]: {
        minWidth: 0,
      },
      [`${NAV_LIST}--vertical .ds-nav-list-label`]: {
        display: 'block',
        minWidth: 0,
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
      },
    },
    '@media (hover: hover)': {
      [`${NAV_LIST}-action`]: {
        opacity: 0,
      },
      [`${NAV_LIST}-item:hover .ds-nav-list-action, ${NAV_LIST}-item:focus-within .ds-nav-list-action`]: {
        opacity: 1,
      },
    },
  },
  focusRing(`${NAV_LIST}-link`),
  focusRing(`${NAV_LIST}-action`),
  preferences(`${NAV_LIST}-link`),
  preferences(`${NAV_LIST}-action`),
  {
    [`${NAV_LIST}-item[data-described] .ds-nav-list-link[data-focus-visible]`]: {
      outline: 'none',
    },
    [`${NAV_LIST}-item[data-described] .ds-nav-list-link[data-focus-visible]::after`]: {
      outline: `${vars['focus.width']} solid ${vars['theme.focus']}`,
      outlineOffset: vars['focus.width'],
    },
    '@media (forced-colors: active)': {
      [`${NAV_LIST}-item[data-described] .ds-nav-list-link[data-focus-visible]::after`]: {
        outlineColor: 'Highlight',
      },
    },
  },
);
