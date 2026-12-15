import type { ReactNode } from 'react';
import type { TierMark } from '../../types.ts';

export interface DrawerRailProps {
  /**
   * Whether the associated modal drawer is currently open (reflected on `aria-expanded`).
   * @example false
   */
  drawerOpen: boolean;

  /**
   * Accessible landmark label for the compact rail aside.
   * @example 'Conversations'
   */
  label: string;

  /**
   * Data attribute mark linking this rail to its generated container-query tier rules.
   */
  mark: TierMark;

  /**
   * Optional compact icon-only controls displayed beneath the rail toggle button.
   */
  rail: ReactNode;

  /**
   * Accessible label for the button that opens the drawer.
   * @example 'Show conversations'
   */
  showLabel: string;

  /**
   * Called with `true` when the user presses the rail button to open the drawer.
   * @example (open) => setDrawerOpen(open)
   */
  onDrawerOpenChange: ((open: boolean) => void) | undefined;
}
