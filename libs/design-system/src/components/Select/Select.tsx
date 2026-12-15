import { Button, FieldError, Label, ListBox, ListBoxItem, Popover, Select as AriaSelect, SelectValue, Text } from 'react-aria-components';
import { useStyles } from '../../hooks/use-styles.ts';
import { FIELD_CSS } from '../../styles.ts';
import { ChevronDownIcon } from '../icons/ChevronDownIcon.tsx';
import { SELECT_CSS } from './styles.ts';
import type { SelectProps } from './types.ts';

export function Select({ label, items, description, errorMessage, ...props }: SelectProps) {
  useStyles('field', FIELD_CSS);
  useStyles('select', SELECT_CSS);

  return (
    <AriaSelect {...props} className="ds-field">
      <Label className="ds-label">{label}</Label>
      <Button className="ds-select-trigger">
        <SelectValue />
        <ChevronDownIcon />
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
