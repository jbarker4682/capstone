import type { ReactNode } from 'react';
import type { ButtonProps as AriaButtonProps } from 'react-aria-components';

export interface ButtonProps extends Omit<AriaButtonProps, 'className' | 'style' | 'children'> {
  /**
   * The visible button label or icon content.
   */
  children: ReactNode;

  /**
   * Renders a 44px square button showing only its icon child; pair with `aria-label` for its accessible name.
   * @example true
   */
  iconOnly?: boolean;

  /**
   * Visual prominence of the button.
   * @example 'secondary'
   */
  variant?: 'primary' | 'secondary';
}
