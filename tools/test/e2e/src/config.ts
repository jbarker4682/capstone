import { join } from 'node:path';
import { defineConfig, devices, type PlaywrightTestConfig, type ReporterDescription } from '@playwright/test';
import { assertBrowserInstalled, type BrowserName } from 'tools-test-common/browser';
import { cdnDir, isCI, reportDir } from 'tools-test-common/reports';

export interface WebServerOptions {
  command: string;
  port: number;
  /** Path that answers once the server has something to test (a health check); default '/'. */
  readyPath?: string;
}

interface CommonOptions {
  browsers?: BrowserName[];
  overrides?: PlaywrightTestConfig;
}

/** Either a server the project starts itself, or the project's test CDN that `e2e-deploy` filled; never both. */
export type E2EConfigOptions = CommonOptions &
  ({ webServer: WebServerOptions; cdn?: never } | { cdn: { port?: number }; webServer?: never });

const CDN_PORT = 4350;

// serve-cdn comes from the e2e project's own tools-deploy install, like the e2e-deploy bins (spec 009 research R7)
function webServerFor(options: E2EConfigOptions): WebServerOptions {
  if (options.webServer) return options.webServer;
  const port = options.cdn.port ?? CDN_PORT;
  // registry.json exists only once e2e-deploy has filled the CDN
  return { command: `serve-cdn --dir ${cdnDir()} --port ${port}`, port, readyPath: '/registry.json' };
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
  const webServer = webServerFor(options);
  const baseURL = `http://127.0.0.1:${webServer.port}`;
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
      command: webServer.command,
      url: `${baseURL}${webServer.readyPath ?? ''}`,
      reuseExistingServer: false,
      timeout: 30_000,
    },
    ...options.overrides,
  });
}
