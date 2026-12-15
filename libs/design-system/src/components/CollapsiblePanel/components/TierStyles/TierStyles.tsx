import { useStyles } from '../../../../hooks/use-styles.ts';
import { collapsiblePanelTiersCss } from '../../functions/collapsible-panel-tiers-css.ts';
import { tiersKey } from '../../functions/tiers-key.ts';
import type { TierStylesProps } from './types.ts';

export function TierStyles({ tiers }: TierStylesProps) {
  useStyles(`collapsible-panel-tiers:${tiersKey(tiers)}`, collapsiblePanelTiersCss(tiers));

  return null;
}
