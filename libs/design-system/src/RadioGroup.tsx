import {
  FieldError,
  Label,
  Radio,
  RadioGroup as AriaRadioGroup,
  Text,
  type RadioGroupProps as AriaRadioGroupProps,
} from 'react-aria-components';
import { fieldCss, focusRing, preferences } from './css.ts';
import { vars } from './generated/tokens.ts';
import { useStyles } from './styles.ts';

export interface RadioOption {
  value: string;
  label: string;
}

export interface RadioGroupProps extends Omit<AriaRadioGroupProps, 'className' | 'style' | 'children'> {
  label: string;
  options: RadioOption[];
  description?: string;
  errorMessage?: string;
}

const radio = '[data-ds] .ds-radio';

export const radioGroupCss = `[data-ds] .ds-radio-group[data-orientation="horizontal"] .ds-radio-options { flex-direction: row; }
[data-ds] .ds-radio-options { display: flex; flex-direction: column; gap: ${vars['space.2']}; }
${radio} { display: inline-flex; align-items: center; gap: ${vars['space.2']}; cursor: pointer; }
${radio}::before { content: ''; width: ${vars['space.4']}; height: ${vars['space.4']}; box-sizing: border-box; border: ${vars['border.width']} solid ${vars['theme.border']}; border-radius: ${vars['radius.full']}; background: ${vars['theme.surface']}; transition: border-width ${vars['duration.fast']}; }
${radio}[data-selected]::before { border: ${vars['space.1']} solid ${vars['theme.accent']}; }
${radio}[data-disabled] { color: ${vars['theme.text-muted']}; cursor: not-allowed; }
${radio}[data-focus-visible]::before { outline: ${vars['focus.width']} solid ${vars['theme.focus']}; outline-offset: ${vars['focus.width']}; }
${focusRing(radio)}
${preferences(radio)}`;

export function RadioGroup({ label, options, description, errorMessage, ...props }: RadioGroupProps) {
  useStyles('field', fieldCss);
  useStyles('radio-group', radioGroupCss);
  return (
    <AriaRadioGroup {...props} className="ds-field ds-radio-group">
      <Label className="ds-label">{label}</Label>
      <div className="ds-radio-options">
        {options.map((option) => (
          <Radio key={option.value} value={option.value} className="ds-radio">
            {option.label}
          </Radio>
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
