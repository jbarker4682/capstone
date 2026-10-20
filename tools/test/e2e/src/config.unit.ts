import { BROWSER_MISSING } from 'tools-test-common/browser';
import { firefox } from '@playwright/test';
import { existsSync } from 'node:fs';
import { createE2EConfig } from './config.ts';

const webServer = { command: 'serve-static public 4310', port: 4310 };

describe('createE2EConfig', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('applies local defaults', () => {
    vi.stubEnv('CI', '');
    const config = createE2EConfig({ webServer });
    expect(config.testDir).toBe('tests/e2e');
    expect(config.testMatch).toBe('**/*.spec.{ts,tsx}');
    expect(config.retries).toBe(0);
    expect(config.projects?.map((p) => p.name)).toEqual(['chromium']);
    expect(config.webServer).toMatchObject({ url: 'http://127.0.0.1:4310', reuseExistingServer: false });
    expect(config.outputDir).toMatch(/dist\/reports\/tools\/test\/e2e\/e2e$/);
    expect(config.reporter).toEqual([['list']]);
  });

  it('waits for the ready path when one is given', () => {
    const config = createE2EConfig({ webServer: { ...webServer, readyPath: '/health' } });
    expect(config.webServer).toMatchObject({ url: 'http://127.0.0.1:4310/health' });
  });

  it('adds retries and junit + html reporters on CI', () => {
    vi.stubEnv('CI', '1');
    const config = createE2EConfig({ webServer });
    expect(config.retries).toBe(1);
    const names = (config.reporter as [string, unknown][]).map(([name]) => name);
    expect(names).toEqual(['list', 'junit', 'html']);
  });

  it.skipIf(existsSync(firefox.executablePath()))('fails fast when an opted-in browser is missing', () => {
    expect(() => createE2EConfig({ webServer, browsers: ['firefox'] })).toThrow(BROWSER_MISSING('firefox'));
  });
});
