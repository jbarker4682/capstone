import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { reportDir } from 'tools-test-common/reports';
import { createFunctionalTestConfig } from '../config.ts';

const globalSetup = fileURLToPath(new URL('../../postgres/global-setup.ts', import.meta.url));

describe('createFunctionalTestConfig in Node mode', () => {
  it('runs tests in Node, not a browser', () => {
    const config = createFunctionalTestConfig({ environment: 'node' });
    expect(config.test?.browser).toBeUndefined();
    expect(config.plugins).toEqual([]);
  });

  it('treats only *.test.ts files as tests', () => {
    expect(createFunctionalTestConfig({ environment: 'node' }).test?.include).toEqual(['tests/functional/**/*.test.ts']);
  });

  it('keeps the shared defaults', () => {
    const { test } = createFunctionalTestConfig({ environment: 'node' });
    expect(test?.globals).toBe(true);
    expect(test?.watch).toBe(false);
  });
});

describe('createFunctionalTestConfig database option', () => {
  it('adds the PostgreSQL global setup', () => {
    expect(createFunctionalTestConfig({ environment: 'node', database: 'postgres' }).test?.globalSetup).toEqual([
      globalSetup,
    ]);
  });

  it('adds no global setup without it', () => {
    expect(createFunctionalTestConfig({ environment: 'node' }).test?.globalSetup).toBeUndefined();
  });
});

describe('createFunctionalTestConfig on CI', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('retries a failed test once and writes JUnit to the functional report dir', () => {
    vi.stubEnv('CI', '1');
    const { test } = createFunctionalTestConfig({ environment: 'node' });
    expect(test?.retry).toBe(1);
    expect(test?.outputFile).toEqual({ junit: join(reportDir('functional'), 'junit.xml') });
  });

  it("keeps a failed browser test's Playwright trace in the reports folder", () => {
    vi.stubEnv('CI', '1');
    expect(createFunctionalTestConfig().test?.browser?.trace).toEqual({
      mode: 'retain-on-failure',
      tracesDir: join(reportDir('functional'), 'traces'),
    });
  });

  it('sets none of them locally', () => {
    vi.stubEnv('CI', '');
    const { test } = createFunctionalTestConfig();
    expect(test?.retry).toBeUndefined();
    expect(test?.reporters).toBeUndefined();
    expect(test?.browser?.trace).toBeUndefined();
  });
});
