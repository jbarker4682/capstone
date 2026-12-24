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
  /** More servers the tests need (e.g. a database-backed API, a fake model), started after the first, in order. */
  services?: WebServerOptions[];
  /** Report folder: 'smoke' keeps a smoke run's reports apart from the e2e run's (default 'e2e'). */
  target?: 'e2e' | 'smoke';
}

export interface CdnOptions {
  port?: number;
  /** Path prefix → URL, forwarded on the CDN's own origin (`serve-cdn --route`), e.g. `{ '/api/chat': 'http://127.0.0.1:4360' }`. */
  routes?: Record<string, string>;
}

/**
 * Either a server the project starts itself, or the project's test CDN that `e2e-deploy` filled; never both. Neither,
 * for a project that tests a command-line job: it opens no port, so Playwright starts no web server, and there are no
 * services either (spec 011 contracts/tool-changes.md); that form may name an already running site as `baseURL`,
 * such as a live deploy for a smoke test (spec 013 Phase 5).
 */
export type E2EConfigOptions = CommonOptions &
  (
    | { webServer: WebServerOptions; cdn?: never; baseURL?: never }
    | { cdn: CdnOptions; webServer?: never; baseURL?: never }
    | { webServer?: never; cdn?: never; services?: never; baseURL?: string }
  );

const CDN_PORT = 4350;

// serve-cdn comes from the e2e project's own tools-deploy install, like the e2e-deploy bins (spec 009 research R7)
function webServerFor(options: E2EConfigOptions): WebServerOptions | undefined {
  if (options.webServer) {return options.webServer;}
  if (!options.cdn) {return undefined;}
  const port = options.cdn.port ?? CDN_PORT;
  const routes = Object.entries(options.cdn.routes ?? {}).map(([prefix, url]) => ` --route ${prefix}=${url}`);
  // registry.json exists only once e2e-deploy has filled the CDN
  return { command: `serve-cdn --dir ${cdnDir()} --port ${port}${routes.join('')}`, port, readyPath: '/registry.json' };
}

// Playwright declares TestConfigWebServer without exporting it; this is that type, read from the config's own field
type PlaywrightWebServer = Exclude<NonNullable<PlaywrightTestConfig['webServer']>, readonly unknown[]>;

function playwrightServer(server: WebServerOptions): PlaywrightWebServer {
  return {
    command: server.command,
    url: `http://127.0.0.1:${server.port}${server.readyPath ?? ''}`,
    reuseExistingServer: false,
    timeout: 30_000,
  };
}

function serviceServer(server: WebServerOptions): PlaywrightWebServer {
  return {
    ...playwrightServer(server),
    // A service may start a container, whose first image pull takes a while
    timeout: 120_000,
    // Playwright's default stop is SIGKILL, which leaves no chance to remove a container; SIGTERM lets with-postgres
    // stop its own (spec 011 spike T002)
    gracefulShutdown: { signal: 'SIGTERM', timeout: 10_000 },
  };
}

const DEVICES: Record<BrowserName, string> = {
  chromium: 'Desktop Chrome',
  firefox: 'Desktop Firefox',
  webkit: 'Desktop Safari',
};

export function createE2EConfig(options: E2EConfigOptions): PlaywrightTestConfig {
  const browsers = options.browsers ?? ['chromium'];
  for (const browser of browsers) {assertBrowserInstalled(browser);}

  const outputDir = reportDir(options.target ?? 'e2e');
  const webServer = webServerFor(options);
  const baseURL = webServer ? `http://127.0.0.1:${webServer.port}` : options.baseURL;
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
    use: { ...(baseURL !== undefined && { baseURL }), trace: 'retain-on-failure' },
    projects: browsers.map((name) => ({ name, use: { ...devices[DEVICES[name]] } })),
    // One server stays a single entry, as before services existed
    ...(webServer && {
      webServer: options.services?.length
        ? [playwrightServer(webServer), ...options.services.map(serviceServer)]
        : playwrightServer(webServer),
    }),
    ...options.overrides,
  });
}
