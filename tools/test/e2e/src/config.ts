import { join } from 'node:path';
import { defineConfig, devices, type PlaywrightTestConfig, type ReporterDescription } from '@playwright/test';
import { assertBrowserInstalled, type BrowserName } from 'tools-test-common/browser';
import { isCI, reportDir } from 'tools-test-common/reports';

export interface E2EConfigOptions {
  webServer: {
    command: string;
    port: number;
    /** Path that answers once the server has something to test (a health check); default '/'. */
    readyPath?: string;
  };
  browsers?: BrowserName[];
  overrides?: PlaywrightTestConfig;
}

const DEVICES: Record<BrowserName, string> = {
  chromium: 'Desktop Chrome',
  firefox: 'Desktop Firefox',
  webkit: 'Desktop Safari',
};

export function createE2EConfig(options: E2EConfigOptions): PlaywrightTestConfig {
  const browsers = options.browsers ?? ['chromium'];
  for (const browser of browsers) assertBrowserInstalled(browser);

  const outputDir = reportDir('e2e');
  const baseURL = `http://127.0.0.1:${options.webServer.port}`;
  const reporter: ReporterDescription[] = isCI()
    ? [
        ['list'],
        ['junit', { outputFile: join(outputDir, 'junit.xml') }],
        ['html', { outputFolder: join(outputDir, 'html'), open: 'never' }],
      ]
    : [['list']];

  return defineConfig({
    testDir: 'tests/e2e',
    testMatch: '**/*.spec.{ts,tsx}',
    retries: isCI() ? 1 : 0,
    outputDir,
    reporter,
    use: { baseURL, trace: 'retain-on-failure' },
    projects: browsers.map((name) => ({ name, use: { ...devices[DEVICES[name]] } })),
    webServer: {
      command: options.webServer.command,
      url: `${baseURL}${options.webServer.readyPath ?? ''}`,
      reuseExistingServer: false,
      timeout: 30_000,
    },
    ...options.overrides,
  });
}
