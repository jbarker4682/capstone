import type { ReactNode } from 'react';
import type { CheckboxFieldProps } from 'react-aria-components';

export interface CheckboxProps extends Omit<CheckboxFieldProps, 'className' | 'style' | 'children'> {
  /**
   * The visible checkbox label.
   */
  children: ReactNode;
}
