import { join } from 'node:path';
import { reportDir } from 'tools-test-common/reports';

describe('vitest.functional.node.config', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("writes its JUnit report to junit-node.xml on CI, beside the browser run's junit.xml", async () => {
    vi.stubEnv('CI', '1');
    const { default: config } = await import('../../vitest.functional.node.config.ts');
    expect(config.test?.outputFile).toEqual({ junit: join(reportDir('functional'), 'junit-node.xml') });
  });
});
