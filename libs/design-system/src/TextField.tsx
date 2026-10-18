import { FieldError, Input, Label, Text, TextField as AriaTextField, type TextFieldProps as AriaTextFieldProps } from 'react-aria-components';
import { fieldCss, focusRing, preferences } from './css.ts';
import { vars } from './generated/tokens.ts';
import { useStyles } from './styles.ts';

export interface TextFieldProps extends Omit<AriaTextFieldProps, 'className' | 'style' | 'children'> {
  label: string;
  description?: string;
  errorMessage?: string;
  placeholder?: string;
}

const input = '[data-ds] .ds-input';

export const textFieldCss = `${input} { font: inherit; padding: ${vars['space.2']}; border: ${vars['border.width']} solid ${vars['theme.border']}; border-radius: ${vars['radius.md']}; background: ${vars['theme.surface']}; color: ${vars['theme.text']}; }
${input}[data-invalid] { border-color: ${vars['theme.danger']}; }
${input}[data-disabled] { border-color: ${vars['theme.disabled']}; background: ${vars['theme.surface-raised']}; }
${focusRing(input)}
${preferences(input)}`;

export function TextField({ label, description, errorMessage, placeholder, ...props }: TextFieldProps) {
  useStyles('field', fieldCss);
  useStyles('text-field', textFieldCss);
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
