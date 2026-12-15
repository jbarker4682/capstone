import { DEFAULT_DESIGN_SYSTEM, DESIGN_SYSTEMS } from '../constants.ts';
import { isDesignSystemKey } from '../functions/is-design-system-key.ts';
import type { DesignSystemKey, DesignSystemOption } from '../types.ts';

const REGISTERED_OPTIONS: Record<DesignSystemKey, DesignSystemOption> = DESIGN_SYSTEMS;

describe('design-system option registry', () => {
  it.each(Object.entries(REGISTERED_OPTIONS))('registers %s under its own key, with a label and CSS for that key', (key, option) => {
    expect(option.key).toBe(key);
    expect(option.label).not.toBe('');
    expect(option.tokensCss).toContain(`[data-ds-system="${key}"]`);
  });

  it('has more than one option and a registered default', () => {
    expect(Object.keys(REGISTERED_OPTIONS).length).toBeGreaterThan(1);
    expect(isDesignSystemKey(DEFAULT_DESIGN_SYSTEM)).toBe(true);
  });

  it('accepts only registered keys', () => {
    for (const key of Object.keys(REGISTERED_OPTIONS)) {
      expect(isDesignSystemKey(key)).toBe(true);
    }

    expect(isDesignSystemKey('not-an-option')).toBe(false);
    // An inherited property is not an option
    expect(isDesignSystemKey('toString')).toBe(false);
    expect(isDesignSystemKey(undefined)).toBe(false);
  });
});
