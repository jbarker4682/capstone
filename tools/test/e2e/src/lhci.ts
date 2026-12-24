import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from '@playwright/test';
import { assertBrowserInstalled } from 'tools-test-common/browser';
import { cdnDir, reportDir } from 'tools-test-common/reports';
import { errorMessage } from './fixtures.ts';

export const LHCI_USAGE =
  'usage: e2e-lhci [--config e2e.deploy.json] [--url /capstone]... [--port 4370] [--route <prefix>=<url>]... [--service <command> --service-ready <url>]';

export interface LhciService {
  /** Run through a shell, like a Playwright webServer command, so `NAME=value node main.js` works. */
  command: string;
  /** Polled until it answers 2xx. */
  ready: string;
}

export interface LhciOptions {
  /** The e2e deploy config that fills the test CDN first (`e2e-deploy`). */
  config: string;
  /** Paths on the test CDN that Lighthouse audits. */
  urls: string[];
  port: number;
  /** `<prefix>=<url>`, forwarded to `serve-cdn --route`. */
  routes: string[];
  service?: LhciService;
}

// Clear of the e2e test CDN (4350) and the platform service (4360), so a local e2e run can stay up
const DEFAULT_PORT = 4370;
const SERVER_DEADLINE_MS = 30_000;
// A service may start a container, whose first image pull takes a while (as in createE2EConfig)
const SERVICE_DEADLINE_MS = 120_000;
const ROUTE = /^\/\S*=https?:\/\/\S+$/;

function fail(message: string): never {
  throw new Error(`e2e-lhci: ${message}\n${LHCI_USAGE}`);
}

export function parseLhciArgs(argv: readonly string[]): LhciOptions {
  const { values } = (() => {
    try {
      return parseArgs({
        args: [...argv],
        options: {
          config: { type: 'string' },
          url: { type: 'string', multiple: true },
          port: { type: 'string' },
          route: { type: 'string', multiple: true },
          service: { type: 'string' },
          'service-ready': { type: 'string' },
        },
        strict: true,
        allowPositionals: false,
      });
    } catch (error) {
      return fail(errorMessage(error));
    }
  })();
  const urls = values.url ?? ['/capstone'];
  for (const url of urls) {if (!url.startsWith('/')) {fail(`--url must be a path starting with /, got ${url}`);}}
  const port = Number(values.port ?? DEFAULT_PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {fail(`--port must be a port number, got ${values.port}`);}
  const routes = values.route ?? [];
  for (const route of routes) {if (!ROUTE.test(route)) {fail(`--route must be <prefix>=<url>, got ${route}`);}}
  const { service, 'service-ready': ready } = values;
  if ((service === undefined) !== (ready === undefined)) {fail('--service and --service-ready go together');}
  return {
    config: values.config ?? 'e2e.deploy.json',
    urls,
    port,
    routes,
    ...(service !== undefined && ready !== undefined && { service: { command: service, ready } }),
  };
}

/** Lighthouse reports sit beside the e2e report folder, not inside it: Playwright empties e2e/ at start. */
export function lhciReportDir(cwd: string = process.cwd()): string {
  return join(dirname(reportDir('e2e', cwd)), 'lhci');
}

/**
 * Starts the report folder empty, so it holds only this run's reports (#160): LHCI's filesystem upload adds each run
 * beside the earlier ones, the way Playwright empties its own report folder first.
 */
export function emptyReportDir(dir: string): void {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
}

export interface LhciConfigOptions {
  baseUrl: string;
  urls: string[];
  chromePath: string;
  outputDir: string;
}

/**
 * The Lighthouse CI config (spec 013 FR-007): three desktop runs per URL, accessibility must be 1 and layout shift
 * under 0.1; load timing is reported as a warning only, because shared CI runners make it noisy.
 */
export function lhciConfig(options: LhciConfigOptions): object {
  return {
    ci: {
      collect: {
        url: options.urls.map((path) => `${options.baseUrl}${path}`),
        numberOfRuns: 3,
        chromePath: options.chromePath,
        settings: { preset: 'desktop', chromeFlags: '--headless=new --no-sandbox' },
      },
      assert: {
        assertions: {
          'categories:accessibility': ['error', { minScore: 1 }],
          'cumulative-layout-shift': ['error', { maxNumericValue: 0.1 }],
          'largest-contentful-paint': ['warn', { maxNumericValue: 2500 }],
          'total-blocking-time': ['warn', { maxNumericValue: 200 }],
        },
      },
      upload: { target: 'filesystem', outputDir: options.outputDir },
    },
  };
}

function exited(child: ChildProcess): Promise<number> {
  return new Promise((done, failed) => {
    child.on('error', failed);
    child.on('exit', (code) => done(code ?? 1));
  });
}

async function waitFor(url: string, ms: number, child: ChildProcess, name: string): Promise<void> {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {throw new Error(`e2e-lhci: ${name} exited with code ${child.exitCode} before ${url} answered`);}
    try {
      if ((await fetch(url)).ok) {return;}
    } catch {
      // not listening yet
    }
    await new Promise((wait) => setTimeout(wait, 250));
  }
  throw new Error(`e2e-lhci: ${url} did not answer within ${ms / 1000} s`);
}

// tools-test-e2e's own @lhci/cli install, beside this package's src/
const LHCI_BIN = fileURLToPath(new URL('../node_modules/.bin/lhci', import.meta.url));

/**
 * Serves the filled test CDN (and the optional service), runs `lhci autorun` against it, and stops every server
 * however the run ends; resolves with LHCI's exit code.
 */
export async function runLhci(options: LhciOptions, projectDir: string): Promise<number> {
  const chromePath = chromium.executablePath();
  assertBrowserInstalled('chromium', chromePath);
  const outputDir = lhciReportDir(projectDir);
  emptyReportDir(outputDir);
  const configFile = join(outputDir, 'lighthouserc.json');
  const baseUrl = `http://127.0.0.1:${options.port}`;
  writeFileSync(configFile, JSON.stringify(lhciConfig({ baseUrl, urls: options.urls, chromePath, outputDir }), null, 2));

  const children: ChildProcess[] = [];
  try {
    // serve-cdn comes from the e2e project's own tools-deploy install, like createE2EConfig's CDN server
    const cdn = spawn(
      join(projectDir, 'node_modules', '.bin', 'serve-cdn'),
      ['--dir', cdnDir(projectDir), '--port', String(options.port), ...options.routes.flatMap((route) => ['--route', route])],
      { cwd: projectDir, stdio: 'inherit' },
    );
    children.push(cdn);
    if (options.service) {
      const service = spawn(options.service.command, { cwd: projectDir, shell: true, stdio: 'inherit' });
      children.push(service);
      await waitFor(options.service.ready, SERVICE_DEADLINE_MS, service, 'the service');
    }
    await waitFor(`${baseUrl}/registry.json`, SERVER_DEADLINE_MS, cdn, 'serve-cdn');
    // LHCI keeps its working files in .lighthouseci/ under its cwd, so it runs in the report folder
    const lhci = spawn(LHCI_BIN, ['autorun', `--config=${configFile}`], { cwd: outputDir, stdio: 'inherit' });
    return await exited(lhci);
  } finally {
    for (const child of children) {if (child.exitCode === null) {child.kill('SIGTERM');}}
  }
}
