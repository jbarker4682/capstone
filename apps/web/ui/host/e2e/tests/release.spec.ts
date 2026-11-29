import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, test, type BrowserContext } from 'tools-test-e2e';

const E2E = resolve(import.meta.dirname, '..');
const HOST = resolve(E2E, '../app');
const SAMPLE = resolve(E2E, '../../design-system-sample/app');
const DSS = '/capstone/design-system';
// Its own CDN and port: releasing here must not change the registry the other tests read
const PORT = 4351;
const ORIGIN = `http://127.0.0.1:${PORT}`;

const bin = (name: string) => join(E2E, 'node_modules/.bin', name);

function run(name: string, args: string[], cwd = E2E): void {
  execFileSync(bin(name), args, { cwd, stdio: 'pipe' });
}

function release(cdn: string, version: string): void {
  const registry = `${cdn}-registry-${version}.json`;
  const entry = { id: 'design-system-sample', name: 'Design system sample', path: DSS, location: `/design-system-sample-app/${version}/` };
  writeFileSync(registry, JSON.stringify({ version: 1, entries: [entry] }));
  run('release', ['--registry', registry, '--cdn', cdn]);
}

/** Opens the sample in a fresh context and returns the version folder it was loaded from. */
async function shownVersion(context: BrowserContext): Promise<string | undefined> {
  try {
    const page = await context.newPage();
    const manifest = page.waitForRequest(/\/design-system-sample-app\/[^/]+\/mf-manifest\.json$/);
    await page.goto(`${ORIGIN}${DSS}`);
    await expect(page.locator('[data-mfe-container]').getByText(`Mounted at ${DSS} (path ${DSS})`, { exact: true })).toBeVisible();
    return new URL((await manifest).url()).pathname.split('/')[2];
  } finally {
    await context.close();
  }
}

test.describe('publish and release', () => {
  test('releasing a registry that points at another version switches the site to it, with no rebuild', async ({ browser }, testInfo) => {
    const cdn = testInfo.outputPath('cdn');
    mkdirSync(cdn, { recursive: true });
    run('publish', ['--host', '--cdn', cdn], HOST);
    run('publish', ['--version', '0.0.1', '--cdn', cdn], SAMPLE);
    run('publish', ['--version', '0.0.2', '--cdn', cdn], SAMPLE);
    release(cdn, '0.0.1');

    const server = spawn(bin('serve-cdn'), ['--dir', cdn, '--port', String(PORT)], { stdio: 'ignore' });
    try {
      await expect.poll(async () => (await fetch(`${ORIGIN}/registry.json`).catch(() => undefined))?.ok).toBe(true);
      expect(await shownVersion(await browser.newContext())).toBe('0.0.1');

      release(cdn, '0.0.2');
      // A new visit, not a same-tab reload: the CDN lets browsers cache registry.json for 60 seconds
      expect(await shownVersion(await browser.newContext())).toBe('0.0.2');
    } finally {
      server.kill();
    }
  });

  test('publishing a version that already exists fails', () => {
    const cdn = test.info().outputPath('cdn');
    run('publish', ['--cdn', cdn], SAMPLE);
    expect(() => run('publish', ['--cdn', cdn], SAMPLE)).toThrow(/already exists; versions are immutable/);
  });
});
