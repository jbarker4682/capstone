import { fileURLToPath } from 'node:url';
import { createUnitTestConfig } from './config.ts';

describe('createUnitTestConfig', () => {
  it('applies workspace defaults', () => {
    const { test } = createUnitTestConfig();
    expect(test?.globals).toBe(true);
    expect(test?.include).toEqual(['src/**/*.unit.{ts,tsx}', 'tests/unit/**/*.{ts,tsx}']);
    expect(test?.environment).toBe('node');
    expect(test?.watch).toBe(false);
    expect(test?.setupFiles).toEqual([fileURLToPath(import.meta.resolve('vi-axe/extend-expect'))]);
  });

  it('maps the dom environment to jsdom', () => {
    expect(createUnitTestConfig({ environment: 'dom' }).test?.environment).toBe('jsdom');
  });

  it('merges overrides on top of defaults', () => {
    const { test } = createUnitTestConfig({ overrides: { test: { testTimeout: 1234 } } });
    expect(test?.testTimeout).toBe(1234);
    expect(test?.globals).toBe(true);
    expect(test?.environment).toBe('node');
  });

  it('runs in node by default', () => {
    expect(typeof document).toBe('undefined');
  });
});
