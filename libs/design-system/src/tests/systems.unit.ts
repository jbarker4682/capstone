import { defaultDesignSystem, designSystems, isDesignSystemKey } from '../systems.ts';

describe('design-system option registry', () => {
  it.each(Object.entries(designSystems))('registers %s under its own key, with a label and CSS for that key', (key, option) => {
    expect(option.key).toBe(key);
    expect(option.label).not.toBe('');
    expect(option.tokensCss).toContain(`[data-ds-system="${key}"]`);
  });

  it('has more than one option and a registered default', () => {
    expect(Object.keys(designSystems).length).toBeGreaterThan(1);
    expect(isDesignSystemKey(defaultDesignSystem)).toBe(true);
  });

  it('accepts only registered keys', () => {
    for (const key of Object.keys(designSystems)) expect(isDesignSystemKey(key)).toBe(true);
    expect(isDesignSystemKey('not-an-option')).toBe(false);
    // An inherited property is not an option
    expect(isDesignSystemKey('toString')).toBe(false);
    expect(isDesignSystemKey(undefined)).toBe(false);
  });
});
