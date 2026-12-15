import { LAYER } from '../../constants.ts';
import { focusRing } from '../../functions/focus-ring.ts';
import { preferences } from '../../functions/preferences.ts';
import { styleSheet } from '../../functions/style-sheet.ts';
import { vars } from '../../generated/tokens.ts';
import { FULL_HEIGHT } from '../DesignSystemRoot/constants.ts';
import {
  BAR_HEIGHT,
  DRAWER_GAP_REM,
  DRAWER_RAIL_SELECTOR,
  DRAWER_SELECTOR,
  EDGE_REM,
  OPEN_REM,
  PANEL_SELECTOR,
  RAIL_REM,
  SEPARATOR_SELECTOR,
} from './constants.ts';

// The toggle is react-aria's Disclosure trigger, so it carries aria-expanded and aria-controls for the panel, and the
// closed panel is hidden from everyone, not only from sight. Disclosure's own element is the flex item and carries
// data-expanded while open (react-aria-components Disclosure.mjs:127). On a full-height window the open panel is
// 17.5rem (or its resized width) beside the content and its children scroll inside it; on a smaller one the open
// panel spans its row, so the content beside it wraps below (WCAG 1.4.10), and the resize edge is hidden. The bar's
// bottom border spans the panel, closed too, as the divider above its content. Only the open content is padded: the
// closed one is hidden="until-found" (react-aria useDisclosure.mjs:33), which keeps its box, so padding would leave
// space under the rail. The resize edge lies over the panel's border, a layer above the content beside it. The drawer's
// rail looks like the closed panel and shows only through the tier rules. The drawer slides in from the inline-start
// edge only when the reader allows motion; its keyframes have one name in every bundle, all with the same frames
export const COLLAPSIBLE_PANEL_CSS = styleSheet(
  {
    [`${PANEL_SELECTOR}, ${DRAWER_RAIL_SELECTOR}`]: {
      flex: `0 0 ${RAIL_REM}rem`,
      minWidth: 0,
      display: 'flex',
      flexDirection: 'column',
      borderInlineEnd: `${vars['border.width']} solid ${vars['theme.border']}`,
      fontFamily: vars['font.family.sans'],
      color: vars['theme.text'],
    },
    [DRAWER_RAIL_SELECTOR]: {
      display: 'none',
    },
    [`${PANEL_SELECTOR}[data-expanded]`]: {
      flexBasis: '100%',
    },
    [`${PANEL_SELECTOR}-area`]: {
      flex: 1,
      minHeight: 0,
      display: 'flex',
      flexDirection: 'column',
    },
    [`${PANEL_SELECTOR}-bar`]: {
      display: 'flex',
      alignItems: 'center',
      gap: vars['space.3'],
      minHeight: BAR_HEIGHT,
      boxSizing: 'border-box',
      paddingInline: vars['space.3'],
      borderBottom: `${vars['border.width']} solid ${vars['theme.border']}`,
    },
    [`${PANEL_SELECTOR}:not([data-expanded]) .ds-collapsible-bar, ${DRAWER_RAIL_SELECTOR} .ds-collapsible-bar`]: {
      justifyContent: 'center',
      paddingInline: vars['space.1'],
    },
    [`${PANEL_SELECTOR}-heading`]: {
      margin: 0,
      fontSize: vars['font.size.md'],
      fontWeight: vars['font.weight.medium'],
    },
    [`${PANEL_SELECTOR}-action`]: {
      flex: 1,
      minWidth: 0,
      display: 'flex',
    },
    [`${PANEL_SELECTOR}-action > *`]: {
      flex: 1,
    },
    [`${PANEL_SELECTOR}-toggle`]: {
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      flex: 'none',
      width: '2.75rem',
      height: '2.75rem',
      padding: 0,
      border: `${vars['border.width']} solid ${vars['theme.border']}`,
      borderRadius: vars['radius.sm'],
      background: 'transparent',
      color: vars['theme.text'],
      cursor: 'pointer',
    },
    [`${PANEL_SELECTOR}-toggle[data-hovered]`]: {
      background: `color-mix(in srgb, ${vars['theme.text']} 7%, transparent)`,
    },
    [`${PANEL_SELECTOR}-rail`]: {
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      gap: vars['space.3'],
      padding: `${vars['space.3']} ${vars['space.1']}`,
    },
    [`${PANEL_SELECTOR}-content`]: {
      display: 'flex',
      flexDirection: 'column',
      gap: vars['space.2'],
    },
    [`${PANEL_SELECTOR}[data-expanded] .ds-collapsible-content`]: {
      padding: vars['space.3'],
    },
    [SEPARATOR_SELECTOR]: {
      display: 'none',
      flex: 'none',
      position: 'relative',
      zIndex: LAYER.inPage,
      width: `${EDGE_REM.over + EDGE_REM.past}rem`,
      marginInlineStart: `-${EDGE_REM.over}rem`,
      marginInlineEnd: `-${EDGE_REM.past}rem`,
      cursor: 'col-resize',
      touchAction: 'none',
      outline: 'none',
    },
    [`${SEPARATOR_SELECTOR}::before`]: {
      content: "''",
      position: 'absolute',
      insetBlock: 0,
      insetInlineStart: `calc(${EDGE_REM.over}rem - ${vars['border.width']})`,
      width: `calc(2 * ${vars['border.width']})`,
      background: 'transparent',
    },
    [`${SEPARATOR_SELECTOR}:hover::before, ${SEPARATOR_SELECTOR}[data-focus-visible]::before, ${SEPARATOR_SELECTOR}[data-moving]::before`]: {
      background: vars['theme.accent'],
    },
    [`@media ${FULL_HEIGHT}`]: {
      [PANEL_SELECTOR]: {
        maxHeight: '100%',
      },
      [`${PANEL_SELECTOR}[data-expanded]`]: {
        flexBasis: `${OPEN_REM}rem`,
      },
      [`${PANEL_SELECTOR}--resizable[data-expanded]`]: {
        flexBasis: 'var(--ds-panel-width)',
      },
      [`${PANEL_SELECTOR}[data-expanded] .ds-collapsible-content`]: {
        flex: 1,
        minHeight: 0,
        overflowY: 'auto',
      },
      [SEPARATOR_SELECTOR]: {
        display: 'flex',
      },
    },
    [`${DRAWER_SELECTOR}-backdrop`]: {
      position: 'fixed',
      inset: 0,
      zIndex: LAYER.modal,
      display: 'flex',
      background: `color-mix(in srgb, ${vars['theme.text']} 40%, transparent)`,
    },
    [DRAWER_SELECTOR]: {
      display: 'flex',
      flexDirection: 'column',
      width: `${OPEN_REM}rem`,
      maxWidth: `calc(100% - ${DRAWER_GAP_REM}rem)`,
      borderInlineEnd: `${vars['border.width']} solid ${vars['theme.border']}`,
      background: vars['theme.surface'],
      color: vars['theme.text'],
      boxShadow: vars['theme.shadow'],
      fontFamily: vars['font.family.sans'],
    },
    [`${DRAWER_SELECTOR}--resizable`]: {
      width: 'var(--ds-panel-width)',
    },
    [`${PANEL_SELECTOR}-dialog`]: {
      flex: 1,
      minHeight: 0,
      display: 'flex',
      flexDirection: 'column',
      outline: 'none',
    },
    [`${DRAWER_SELECTOR} .ds-collapsible-content`]: {
      flex: 1,
      minHeight: 0,
      overflowY: 'auto',
      padding: vars['space.3'],
    },
    '@keyframes ds-collapsible-drawer-in': {
      from: {
        transform: 'translateX(-100%)',
      },
    },
    '@keyframes ds-collapsible-drawer-in-rtl': {
      from: {
        transform: 'translateX(100%)',
      },
    },
    '@media (prefers-reduced-motion: no-preference)': {
      [`${DRAWER_SELECTOR}[data-entering]`]: {
        animation: `ds-collapsible-drawer-in ${vars['duration.fast']} ease-out`,
      },
      [`${DRAWER_SELECTOR}[data-entering]:dir(rtl)`]: {
        animationName: 'ds-collapsible-drawer-in-rtl',
      },
    },
  },
  focusRing(`${PANEL_SELECTOR}-toggle`),
  focusRing(SEPARATOR_SELECTOR),
  focusRing(`${PANEL_SELECTOR}-dialog`),
  preferences(`${PANEL_SELECTOR}-toggle`),
  preferences(SEPARATOR_SELECTOR),
  preferences(DRAWER_SELECTOR),
);
