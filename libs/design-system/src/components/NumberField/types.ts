import type { NumberFieldProps as AriaNumberFieldProps } from 'react-aria-components';

export interface NumberFieldProps extends Omit<AriaNumberFieldProps, 'className' | 'style' | 'children'> {
  /**
   * The visible label associated with the numeric input.
   * @example 'Amount'
   */
  label: string;

  /**
   * Optional ISO 4217 currency code that formats the number as currency in the user's locale.
   * @example 'USD'
   */
  currency?: string;

  /**
   * Optional helper copy rendered below the input.
   * @example 'Enter an amount greater than zero.'
   */
  description?: string;

  /**
   * Optional validation error message rendered when the field is invalid.
   * @example 'Amount must be positive.'
   */
  errorMessage?: string;
}
