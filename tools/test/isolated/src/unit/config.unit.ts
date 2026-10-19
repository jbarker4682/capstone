import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { reportDir } from 'tools-test-common/reports';
import { createUnitTestConfig } from './config.ts';

describe('createUnitTestConfig', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('applies workspace defaults', () => {
    const { test } = createUnitTestConfig();
    expect(test?.globals).toBe(true);
    expect(test?.include).toEqual(['src/**/*.unit.{ts,tsx}', 'tests/unit/**/*.{ts,tsx}']);
    expect(test?.environment).toBe('node');
    expect(test?.watch).toBe(false);
    expect(test?.setupFiles).toEqual([fileURLToPath(new URL('../shared/setup.ts', import.meta.url))]);
    expect(test?.attachmentsDir).toBe(join(reportDir('unit'), 'attachments'));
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

  it('uses only the default reporter locally', () => {
    vi.stubEnv('CI', '');
    expect(createUnitTestConfig().test?.reporters).toBeUndefined();
  });

  it('writes JUnit to the unit report dir on CI', () => {
    vi.stubEnv('CI', '1');
    const { test } = createUnitTestConfig();
    expect(test?.reporters).toEqual(['default', 'junit']);
    expect(test?.outputFile).toEqual({ junit: join(reportDir('unit'), 'junit.xml') });
  });
});
