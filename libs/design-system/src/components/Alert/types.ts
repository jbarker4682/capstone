import type { ReactNode } from 'react';

export type AlertTone = 'info' | 'warning' | 'error';

export interface AlertProps {
  /**
   * The visible alert message content announced inside the live region.
   */
  children: ReactNode;

  /**
   * Semantic severity that selects the alert's live-region role, icon, hidden tone prefix, and accent border.
   * @example 'error'
   */
  tone: AlertTone;

  /**
   * Optional secondary action button rendered outside the live region beside the alert message.
   * @example { label: 'Retry', onPress: () => {} }
   */
  action?: {
    label: string;
    onPress: () => void;
  };
}
