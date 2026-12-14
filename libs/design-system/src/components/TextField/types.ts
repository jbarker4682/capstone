import type { TextFieldProps as AriaTextFieldProps } from 'react-aria-components';

export interface TextFieldProps extends Omit<AriaTextFieldProps, 'className' | 'style' | 'children'> {
  /**
   * The visible label associated with the text input.
   * @example 'Description'
   */
  label: string;

  /**
   * Optional helper copy rendered below the input.
   * @example 'Enter a short summary.'
   */
  description?: string;

  /**
   * Optional validation error message rendered when the field is invalid.
   * @example 'Description is required.'
   */
  errorMessage?: string;

  /**
   * Optional hint text shown when the input is empty.
   * @example 'Coffee with client'
   */
  placeholder?: string;
}
