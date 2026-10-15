import { fileURLToPath } from 'node:url';
import { assertBrowserInstalled, BROWSER_MISSING, createFunctionalTestConfig } from './config.ts';

describe('assertBrowserInstalled', () => {
  it('fails with the workspace install command when the browser is missing', () => {
    expect(() => assertBrowserInstalled('/nonexistent/chromium')).toThrow(BROWSER_MISSING);
  });
});

describe('createFunctionalTestConfig', () => {
  it('applies browser-mode defaults', () => {
    const { test } = createFunctionalTestConfig();
    expect(test?.globals).toBe(true);
    expect(test?.include).toEqual(['tests/functional/**/*.{ts,tsx}']);
    expect(test?.watch).toBe(false);
    expect(test?.setupFiles).toEqual([fileURLToPath(new URL('../shared/setup.ts', import.meta.url))]);
    expect(test?.browser?.enabled).toBe(true);
    expect(test?.browser?.headless).toBe(true);
    expect(test?.browser?.instances).toEqual([{ browser: 'chromium' }]);
  });

  it('merges overrides on top of defaults', () => {
    const { test } = createFunctionalTestConfig({ overrides: { test: { testTimeout: 1234 } } });
    expect(test?.testTimeout).toBe(1234);
    expect(test?.browser?.enabled).toBe(true);
  });
});
