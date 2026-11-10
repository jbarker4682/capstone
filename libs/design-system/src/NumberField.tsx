import {
  FieldError,
  Input,
  Label,
  NumberField as AriaNumberField,
  Text,
  type NumberFieldProps as AriaNumberFieldProps,
} from 'react-aria-components';
import { fieldCss } from './css.ts';
import { textFieldCss } from './TextField.tsx';
import { useStyles } from './styles.ts';

export interface NumberFieldProps extends Omit<AriaNumberFieldProps, 'className' | 'style' | 'children'> {
  label: string;
  description?: string;
  errorMessage?: string;
  /** ISO 4217 code: formats the value as money in the user's locale, e.g. `USD`. */
  currency?: string;
}

// The input looks and behaves like TextField's, so it reuses that style sheet rather than a copy
export function NumberField({ label, description, errorMessage, currency, formatOptions, ...props }: NumberFieldProps) {
  useStyles('field', fieldCss);
  useStyles('text-field', textFieldCss);
  const format: Intl.NumberFormatOptions | undefined =
    currency === undefined ? formatOptions : { ...formatOptions, style: 'currency', currency };
  return (
    <AriaNumberField {...props} {...(format !== undefined && { formatOptions: format })} className="ds-field">
      <Label className="ds-label">{label}</Label>
      <Input className="ds-input" />
      {description && (
        <Text slot="description" className="ds-description">
          {description}
        </Text>
      )}
      <FieldError className="ds-error">{errorMessage}</FieldError>
    </AriaNumberField>
  );
}
