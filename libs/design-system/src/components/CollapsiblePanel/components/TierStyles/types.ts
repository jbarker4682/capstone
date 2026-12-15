import type { CollapsiblePanelTiers } from '../../types.ts';

export interface TierStylesProps {
  /**
   * Responsive container-query thresholds whose scoped CSS rules are registered while mounted.
   */
  tiers: CollapsiblePanelTiers;
}
