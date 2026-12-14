import type { ReactNode } from 'react';
import type { DesignSystemKey } from '../../types.ts';

export type Theme = 'light' | 'dark';

export interface DesignSystemRootProps {
  /**
   * The rendered application or micro-frontend tree wrapped in the design-system scope.
   */
  children: ReactNode;

  /**
   * Whether a micro-frontend root fills the space the host gives it so its own areas scroll independently.
   * Without it, the root grows with its content.
   * @example true
   */
  fill?: boolean | undefined;

  /**
   * Whether this is the page's outermost host root, which fills the viewport and removes the body margin.
   * @example true
   */
  page?: boolean | undefined;

  /**
   * Pins one design-system option instead of following the page's active choice (`setPageDesignSystem`).
   * @example 'capstone'
   */
  system?: DesignSystemKey | undefined;

  /**
   * Pins the light or dark color scheme; omit to follow the user's system preference.
   * @example 'dark'
   */
  theme?: Theme | undefined;
}
