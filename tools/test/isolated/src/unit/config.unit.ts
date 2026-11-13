import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { reportDir } from 'tools-test-common/reports';
import { configDefaults } from 'vitest/config';
import { ciReporters } from '../shared/ci-test-settings.ts';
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

  it("keeps Vitest's default reporters, adds JUnit in the unit report dir, and retries a failed test once on CI", () => {
    vi.stubEnv('CI', '1');
    vi.stubEnv('NX_TASK_TARGET_PROJECT', 'tools-test-isolated');
    vi.stubEnv('NX_TASK_TARGET_TARGET', 'unit');
    const { test } = createUnitTestConfig();
    expect(test?.reporters).toEqual(ciReporters(configDefaults.reporters, 'tools-test-isolated:unit'));
    expect(test?.outputFile).toEqual({ junit: join(reportDir('unit'), 'junit.xml') });
    expect(test?.retry).toBe(1);
  });

  it('does not retry locally', () => {
    vi.stubEnv('CI', '');
    expect(createUnitTestConfig().test?.retry).toBeUndefined();
  });
});
