import type { CSSProperties, ReactNode } from 'react';

export interface DrawerProps {
  /**
   * Optional action control shown in the drawer header bar beside the heading.
   */
  action: ReactNode;

  /**
   * Panel body rendered inside the modal drawer while open.
   */
  children: ReactNode;

  /**
   * Whether the modal drawer is currently open.
   * @example true
   */
  drawerOpen: boolean;

  /**
   * Optional heading text rendered in the drawer bar.
   * @example 'Conversations'
   */
  heading: string | undefined;

  /**
   * Accessible label for the button that closes the drawer.
   * @example 'Hide conversations'
   */
  hideLabel: string;

  /**
   * Accessible name for the modal dialog landmark.
   * @example 'Conversations'
   */
  label: string;

  /**
   * Optional CSS custom property style carrying the resized panel width (`--ds-panel-width`).
   * @example { '--ds-panel-width': '20rem' }
   */
  width: (CSSProperties & Record<'--ds-panel-width', string>) | undefined;

  /**
   * Called when the drawer requests an open or close state transition.
   * @example (open) => setDrawerOpen(open)
   */
  onDrawerOpenChange: ((open: boolean) => void) | undefined;
}
