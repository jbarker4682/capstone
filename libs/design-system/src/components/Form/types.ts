import type { ReactNode } from 'react';
import type { FormProps as AriaFormProps } from 'react-aria-components';

export interface FormProps extends Omit<AriaFormProps, 'className' | 'style' | 'children'> {
  /**
   * The form fields and action controls rendered inside the form.
   */
  children: ReactNode;
}
