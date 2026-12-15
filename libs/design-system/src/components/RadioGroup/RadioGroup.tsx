import { FieldError, Label, RadioButton, RadioField, RadioGroup as AriaRadioGroup, Text } from 'react-aria-components';
import { useStyles } from '../../hooks/use-styles.ts';
import { FIELD_CSS } from '../../styles.ts';
import { RADIO_GROUP_CSS } from './styles.ts';
import type { RadioGroupProps } from './types.ts';

export function RadioGroup({ label, options, description, errorMessage, ...props }: RadioGroupProps) {
  useStyles('field', FIELD_CSS);
  useStyles('radio-group', RADIO_GROUP_CSS);

  return (
    <AriaRadioGroup {...props} className="ds-field ds-radio-group">
      <Label className="ds-label">{label}</Label>
      <div className="ds-radio-options">
        {options.map((option) => (
          <RadioField key={option.value} value={option.value}>
            <RadioButton className="ds-radio">{option.label}</RadioButton>
          </RadioField>
        ))}
      </div>
      {description && (
        <Text slot="description" className="ds-description">
          {description}
        </Text>
      )}
      <FieldError className="ds-error">{errorMessage}</FieldError>
    </AriaRadioGroup>
  );
}
