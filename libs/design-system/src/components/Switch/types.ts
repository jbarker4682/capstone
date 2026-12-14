import type { ReactNode } from 'react';
import type { SwitchFieldProps } from 'react-aria-components';

export interface SwitchProps extends Omit<SwitchFieldProps, 'className' | 'style' | 'children'> {
  /**
   * The visible switch label.
   */
  children: ReactNode;
}
