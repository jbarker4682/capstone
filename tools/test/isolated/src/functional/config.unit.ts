import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertBrowserInstalled, BROWSER_MISSING } from 'tools-test-common/browser';
import { reportDir } from 'tools-test-common/reports';
import { createFunctionalTestConfig } from './config.ts';

describe('assertBrowserInstalled', () => {
  it('fails with the workspace install command when the browser is missing', () => {
    expect(() => assertBrowserInstalled('chromium', '/nonexistent/chromium')).toThrow(BROWSER_MISSING('chromium'));
  });
});

describe('createFunctionalTestConfig', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('applies browser-mode defaults', () => {
    const { test } = createFunctionalTestConfig();
    expect(test?.globals).toBe(true);
    expect(test?.include).toEqual(['tests/functional/**/*.{ts,tsx}']);
    expect(test?.watch).toBe(false);
    expect(test?.setupFiles).toEqual([fileURLToPath(new URL('../shared/setup.ts', import.meta.url))]);
    expect(test?.browser?.enabled).toBe(true);
    expect(test?.browser?.headless).toBe(true);
    expect(test?.browser?.instances).toEqual([{ browser: 'chromium' }]);
    expect(test?.browser?.screenshotDirectory).toBe(join(reportDir('functional'), 'screenshots'));
  });

  it('merges overrides on top of defaults', () => {
    const { test } = createFunctionalTestConfig({ overrides: { test: { testTimeout: 1234 } } });
    expect(test?.testTimeout).toBe(1234);
    expect(test?.browser?.enabled).toBe(true);
  });

  it('uses only the default reporter locally', () => {
    vi.stubEnv('CI', '');
    expect(createFunctionalTestConfig().test?.reporters).toBeUndefined();
  });

  it('writes JUnit to the functional report dir on CI', () => {
    vi.stubEnv('CI', '1');
    const { test } = createFunctionalTestConfig();
    expect(test?.reporters).toEqual(['default', 'junit']);
    expect(test?.outputFile).toEqual({ junit: join(reportDir('functional'), 'junit.xml') });
  });
});
