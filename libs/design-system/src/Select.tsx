import {
  Button,
  FieldError,
  Label,
  ListBox,
  ListBoxItem,
  Popover,
  Select as AriaSelect,
  SelectValue,
  Text,
  type SelectProps as AriaSelectProps,
} from 'react-aria-components';
import { fieldCss, focusRing, preferences } from './css.ts';
import { ChevronDown } from './icons.tsx';
import { vars } from './generated/tokens.ts';
import { useStyles } from './styles.ts';

export interface SelectItem {
  id: string;
  label: string;
}

export interface SelectProps extends Omit<AriaSelectProps<SelectItem>, 'className' | 'style' | 'children' | 'items'> {
  label: string;
  items: SelectItem[];
  description?: string;
  errorMessage?: string;
}

const trigger = '[data-ds] .ds-select-trigger';
const option = '[data-ds] .ds-option';

export const selectCss = `${trigger} { display: flex; justify-content: space-between; gap: ${vars['space.2']}; font: inherit; padding: ${vars['space.2']}; border: ${vars['border.width']} solid ${vars['theme.border']}; border-radius: ${vars['radius.md']}; background: ${vars['theme.surface']}; color: ${vars['theme.text']}; cursor: pointer; }
${trigger}[data-disabled] { border-color: ${vars['theme.disabled']}; cursor: not-allowed; }
[data-ds] .ds-popover { min-width: var(--trigger-width); background: ${vars['theme.surface']}; color: ${vars['theme.text']}; border: ${vars['border.width']} solid ${vars['theme.border']}; border-radius: ${vars['radius.md']}; box-shadow: ${vars['theme.shadow']}; font-family: ${vars['font.family.sans']}; }
[data-ds] .ds-listbox { padding: ${vars['space.1']}; outline: none; }
${option} { padding: ${vars['space.2']}; border-radius: ${vars['radius.sm']}; cursor: pointer; }
${option}[data-focused], ${option}[data-selected] { background: ${vars['theme.accent']}; color: ${vars['theme.accent-text']}; }
${focusRing(trigger)}
${focusRing(option)}
${preferences(trigger)}
${preferences(option)}`;

export function Select({ label, items, description, errorMessage, ...props }: SelectProps) {
  useStyles('field', fieldCss);
  useStyles('select', selectCss);
  return (
    <AriaSelect {...props} className="ds-field">
      <Label className="ds-label">{label}</Label>
      <Button className="ds-select-trigger">
        <SelectValue />
        <ChevronDown />
      </Button>
      {description && (
        <Text slot="description" className="ds-description">
          {description}
        </Text>
      )}
      <FieldError className="ds-error">{errorMessage}</FieldError>
      <Popover className="ds-popover">
        <ListBox items={items} className="ds-listbox">
          {(item) => (
            <ListBoxItem id={item.id} textValue={item.label} className="ds-option">
              {item.label}
            </ListBoxItem>
          )}
        </ListBox>
      </Popover>
    </AriaSelect>
  );
}
