import { FieldError, Input, Label, NumberField as AriaNumberField, Text } from 'react-aria-components';
import { useStyles } from '../../hooks/use-styles.ts';
import { FIELD_CSS } from '../../styles.ts';
import { TEXT_FIELD_CSS } from '../TextField/styles.ts';
import type { NumberFieldProps } from './types.ts';

// The input looks and behaves like TextField's, so it reuses that style sheet rather than a copy
export function NumberField({ label, description, errorMessage, currency, formatOptions, ...props }: NumberFieldProps) {
  useStyles('field', FIELD_CSS);
  useStyles('text-field', TEXT_FIELD_CSS);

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
