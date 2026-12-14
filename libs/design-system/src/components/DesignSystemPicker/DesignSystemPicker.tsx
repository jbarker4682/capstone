import { chooseDesignSystem } from '../../functions/choose-design-system.ts';
import { isDesignSystemKey } from '../../functions/is-design-system-key.ts';
import { usePageDesignSystem } from '../../hooks/use-page-design-system.ts';
import { Select } from '../Select/Select.tsx';
import { ITEMS } from './constants.ts';
import type { DesignSystemPickerProps } from './types.ts';

/** Switches every page to the chosen design-system option and keeps the choice in this browser. */
export function DesignSystemPicker({ storage = window.localStorage }: DesignSystemPickerProps) {
  const current = usePageDesignSystem();

  return (
    <Select
      label="Design system (every page, saved in this browser)"
      items={ITEMS}
      value={current}
      onChange={(key) => {
        if (isDesignSystemKey(key)) {
          chooseDesignSystem(storage, key);
        }
      }}
    />
  );
}
