import type { SelectProps as AriaSelectProps } from 'react-aria-components';

export interface SelectItem {
  /**
   * Stable identifier reported as the selected key.
   * @example 'travel'
   */
  id: string;

  /**
   * Visible text label rendered in the listbox and trigger.
   * @example 'Travel'
   */
  label: string;
}

export interface SelectProps extends Omit<AriaSelectProps<SelectItem>, 'className' | 'style' | 'children' | 'items'> {
  /**
   * The selectable items offered in the dropdown listbox.
   */
  items: SelectItem[];

  /**
   * The visible label associated with the select trigger.
   * @example 'Category'
   */
  label: string;

  /**
   * Optional helper copy rendered below the trigger.
   * @example 'Choose a category for this expense.'
   */
  description?: string;

  /**
   * Optional validation error message rendered when the field is invalid.
   * @example 'Category is required.'
   */
  errorMessage?: string;
}
