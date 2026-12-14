import { FieldError, Input, Label, Text, TextField as AriaTextField } from 'react-aria-components';
import { useStyles } from '../../hooks/use-styles.ts';
import { FIELD_CSS } from '../../styles.ts';
import { TEXT_FIELD_CSS } from './styles.ts';
import type { TextFieldProps } from './types.ts';

export function TextField({ label, description, errorMessage, placeholder, ...props }: TextFieldProps) {
  useStyles('field', FIELD_CSS);
  useStyles('text-field', TEXT_FIELD_CSS);

  return (
    <AriaTextField {...props} className="ds-field">
      <Label className="ds-label">{label}</Label>
      <Input className="ds-input" {...(placeholder !== undefined && { placeholder })} />
      {description && (
        <Text slot="description" className="ds-description">
          {description}
        </Text>
      )}
      <FieldError className="ds-error">{errorMessage}</FieldError>
    </AriaTextField>
  );
}
