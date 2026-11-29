import { chooseDesignSystem } from './design-system-choice.ts';
import { usePageDesignSystem } from './page-design-system.ts';
import { Select, type SelectItem } from './Select.tsx';
import { designSystems, isDesignSystemKey } from './systems.ts';

// The choices come from the design system's option registry; no page names any of them
const ITEMS: SelectItem[] = Object.entries(designSystems).map(([id, { label }]) => ({ id, label }));

export interface DesignSystemPickerProps {
  /** Where the choice is kept; the page's localStorage unless a test hands in another. */
  storage?: Pick<Storage, 'setItem'>;
}

/** Switches every page to the chosen design-system option and keeps the choice in this browser. */
export function DesignSystemPicker({ storage = window.localStorage }: DesignSystemPickerProps) {
  const current = usePageDesignSystem();
  return (
    <Select
      label="Design system (every page, saved in this browser)"
      items={ITEMS}
      selectedKey={current}
      onSelectionChange={(key) => {
        if (isDesignSystemKey(key)) chooseDesignSystem(storage, key);
      }}
    />
  );
}
