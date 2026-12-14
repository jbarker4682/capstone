import type { ReactNode } from 'react';

export interface PageProps {
  /**
   * The page content constrained to the design-system reading width.
   */
  children: ReactNode;
}
