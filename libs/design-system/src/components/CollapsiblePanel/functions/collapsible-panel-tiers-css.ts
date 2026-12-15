import { styleSheet } from '../../../functions/style-sheet.ts';
import { SHORT_WINDOW } from '../../DesignSystemRoot/constants.ts';
import { DRAWER_RAIL_SELECTOR, OPEN_REM, PANEL_SELECTOR, SEPARATOR_SELECTOR } from '../constants.ts';
import type { CollapsiblePanelTiers } from '../types.ts';
import { tiersKey } from './tiers-key.ts';

/**
 * The tier rules for one set of widths. A container query takes no `var()`, so the widths are written in as rem
 * lengths, and each set has its own style sheet, selecting the parts that carry its key. They outrank the window rules
 * above (one more attribute in every selector), so the row's width alone decides: from `railBelow` the panel as on a
 * full-height window, never wider than the row less the content's minimum; below it the panel and its edge are gone,
 * and from `hiddenBelow` the drawer's rail stands in; on a short window nothing shows.
 */
export function collapsiblePanelTiersCss(tiers: CollapsiblePanelTiers): string {
  const key = tiersKey(tiers);
  const tiered = `${PANEL_SELECTOR}[data-ds-tiers="${key}"]`;
  const edge = `${SEPARATOR_SELECTOR}[data-ds-tiers="${key}"]`;
  const rail = `${DRAWER_RAIL_SELECTOR}[data-ds-tiers="${key}"]`;
  const { container, railBelow, hiddenBelow, contentMin } = tiers;

  return styleSheet({
    [`@container ${container} (width >= ${railBelow}rem)`]: {
      [tiered]: {
        maxHeight: '100%',
        maxWidth: `calc(100cqi - ${contentMin}rem)`,
      },
      [`${tiered}[data-expanded]`]: {
        flexBasis: `${OPEN_REM}rem`,
      },
      [`${tiered}.ds-collapsible--resizable[data-expanded]`]: {
        flexBasis: 'var(--ds-panel-width)',
      },
      [`${tiered}[data-expanded] .ds-collapsible-content`]: {
        flex: 1,
        minHeight: 0,
        overflowY: 'auto',
      },
      [edge]: {
        display: 'flex',
      },
    },
    [`@container ${container} (width < ${railBelow}rem)`]: {
      [`${tiered}, ${edge}`]: {
        display: 'none',
      },
    },
    [`@container ${container} (${hiddenBelow}rem <= width < ${railBelow}rem)`]: {
      [rail]: {
        display: 'flex',
      },
    },
    [`@media ${SHORT_WINDOW}`]: {
      [`${tiered}, ${edge}, ${rail}`]: {
        display: 'none',
      },
    },
  });
}
