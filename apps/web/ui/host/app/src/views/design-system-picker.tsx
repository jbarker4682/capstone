import { designSystems, isDesignSystemKey, Select, usePageDesignSystem, type SelectItem } from 'design-system';
import { chooseDesignSystem } from '../design-system-choice.ts';

// The choices come from the design system's option registry; the host names none of them
const ITEMS: SelectItem[] = Object.entries(designSystems).map(([id, { label }]) => ({ id, label }));

export interface DesignSystemPickerProps {
  /** Where the choice is kept; the page's localStorage unless a test hands in another. */
  storage?: Pick<Storage, 'setItem'>;
}

export function DesignSystemPicker({ storage = window.localStorage }: DesignSystemPickerProps) {
  const current = usePageDesignSystem();
  return (
    <Select
      label="Design system"
      items={ITEMS}
      selectedKey={current}
      onSelectionChange={(key) => {
        if (isDesignSystemKey(key)) chooseDesignSystem(storage, key);
      }}
    />
  );
}
