import type { TextFieldProps } from '../TextField/types.ts';

export interface TextAreaProps extends TextFieldProps {
  /**
   * Removes the field's own border and background for containers that draw them (such as a question box) and adjusts inner padding.
   * @example true
   */
  bare?: boolean;

  /**
   * Hides the visible `<Label>` while keeping `label` as `aria-label` for fields whose surroundings make their purpose clear.
   * @example true
   */
  hideLabel?: boolean;

  /**
   * Maximum number of rows the textarea grows to before scrolling internally.
   * Defaults to `8`.
   * @example 6
   */
  maxRows?: number;

  /**
   * Submits the enclosing form on plain `Enter` while letting `Shift+Enter` insert a newline; ignored during IME composition or when disabled.
   * @example true
   */
  submitOnEnter?: boolean;
}
