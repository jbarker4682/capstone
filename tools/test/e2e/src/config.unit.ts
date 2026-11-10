import { BROWSER_MISSING } from 'tools-test-common/browser';
import { firefox } from '@playwright/test';
import { existsSync } from 'node:fs';
import { cdnDir } from 'tools-test-common/reports';
import { createE2EConfig, type E2EConfigOptions } from './config.ts';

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

  it('serves the project test CDN on port 4350, ready once the registry is released', () => {
    const config = createE2EConfig({ cdn: {} });
    expect(config.webServer).toMatchObject({
      command: `serve-cdn --dir ${cdnDir()} --port 4350`,
      url: 'http://127.0.0.1:4350/registry.json',
    });
    expect(config.use?.baseURL).toBe('http://127.0.0.1:4350');
  });

  it('serves the test CDN on another port when asked', () => {
    const config = createE2EConfig({ cdn: { port: 4351 } });
    expect(config.webServer).toMatchObject({ url: 'http://127.0.0.1:4351/registry.json' });
  });

  it('takes a web server or the test CDN, not both', () => {
    expectTypeOf({ webServer, cdn: {} }).not.toExtend<E2EConfigOptions>();
    expectTypeOf({ webServer }).toExtend<E2EConfigOptions>();
    expectTypeOf({ cdn: {} }).toExtend<E2EConfigOptions>();
  });

  it('starts no web server and has no base URL for a command-line job', () => {
    const config = createE2EConfig({});
    expect(config.webServer).toBeUndefined();
    expect(config.use?.baseURL).toBeUndefined();
    expect(config.testDir).toBe('tests/e2e');
    expectTypeOf({}).toExtend<E2EConfigOptions>();
    // Services start after the main server, so a job without one has none
    expectTypeOf({ services: [webServer] }).not.toExtend<E2EConfigOptions>();
  });

  it.skipIf(existsSync(firefox.executablePath()))('fails fast when an opted-in browser is missing', () => {
    expect(() => createE2EConfig({ webServer, browsers: ['firefox'] })).toThrow(BROWSER_MISSING('firefox'));
  });
});
