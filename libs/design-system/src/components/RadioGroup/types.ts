import type { RadioGroupProps as AriaRadioGroupProps } from 'react-aria-components';

export interface RadioOption {
  /**
   * The visible text displayed beside this radio option.
   * @example 'Monthly'
   */
  label: string;

  /**
   * The underlying option value reported by the radio group when selected.
   * @example 'monthly'
   */
  value: string;
}

export interface RadioGroupProps extends Omit<AriaRadioGroupProps, 'className' | 'style' | 'children'> {
  /**
   * The visible legend/label naming the radio group.
   * @example 'Billing cadence'
   */
  label: string;

  /**
   * The selectable radio options rendered inside the group.
   */
  options: RadioOption[];

  /**
   * Optional helper copy rendered below the options.
   * @example 'Choose how often to summarize expenses.'
   */
  description?: string;

  /**
   * Optional validation error message rendered when the group is invalid.
   * @example 'Select one option.'
   */
  errorMessage?: string;
}
