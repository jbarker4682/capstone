import { readdirSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { checkA11y, expect, test } from 'tools-test-e2e';

declare global {
  interface Window {
    capstone: {
      mount(base: string, selector: string, props?: Record<string, unknown>): Promise<void>;
      unmount(base: string, selector: string): Promise<void>;
    };
  }
}

type Page = Parameters<typeof checkA11y>[0];

const output = resolve(import.meta.dirname, '../../../../../dist/tools/build/fixtures/web');
const PRIMARY = 'rgb(11, 92, 173)';
const A = '/mfe/web/';
const B = '/mfe/web2/';

function mount(page: Page, base: string, selector: string, props: Record<string, unknown> = {}): Promise<void> {
  return page.evaluate(([b, s, p]) => window.capstone.mount(b, s, p), [base, selector, props] as const);
}

function unmount(page: Page, base: string, selector: string): Promise<void> {
  return page.evaluate(([b, s]) => window.capstone.unmount(b, s), [base, selector] as const);
}

test('emits JavaScript plus federation metadata, with the catalog group as its own chunk', () => {
  const files = readdirSync(output, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(output, join(entry.parentPath, entry.name)));
  expect(files).toContain('main.js');
  // Federation is wired in: the remote entry and the manifest the host loads
  expect(files).toContain('remoteEntry.js');
  expect(files).toContain('mf-manifest.json');
  // Our output rule: nothing but JavaScript and the federation metadata tools-build allows
  const ALLOWED = ['.vite/manifest.json', 'mf-manifest.json', 'mf-stats.json'];
  expect(files.filter((file) => !file.endsWith('.js') && !ALLOWED.includes(file))).toEqual([]);
  expect(files.some((file) => /^chunks\/catalog-[\w-]+\.js$/.test(file))).toBe(true);
});

test.describe('in the shell', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/capstone');
  });

  test('mounts with props and loads the catalog chunk only on use', async ({ page }) => {
    const chunkRequests: string[] = [];
    page.on('request', (request) => {
      if (request.url().includes('/chunks/catalog-')) {chunkRequests.push(request.url());}
    });

    await mount(page, A, '#a', { name: 'Ada' });
    const a = page.locator('#a');
    await expect(a.getByText('Hello, Ada')).toBeVisible();
    await expect(a.locator('.greeting')).toHaveCSS('color', PRIMARY);
    await expect(page.locator('#b')).toBeEmpty();
    expect(chunkRequests).toEqual([]);

    await a.getByRole('button', { name: 'Show card' }).click();
    await expect(a.getByRole('region', { name: 'Catalog card' })).toBeVisible();
    expect(chunkRequests).toHaveLength(1);
    expect(await checkA11y(page)).toHaveNoViolations();
  });

  test('unmount empties the container and removes every style; remount restores them', async ({ page }) => {
    const a = page.locator('#a');
    await mount(page, A, '#a', { name: 'Ada' });
    await a.getByRole('button', { name: 'Show card' }).click();
    await expect(a.getByRole('region', { name: 'Catalog card' })).toBeVisible();
    await expect(page.locator('style[data-mfe]')).toHaveCount(2);

    await unmount(page, A, '#a');
    await expect(a).toBeEmpty();
    await expect(page.locator('style[data-mfe]')).toHaveCount(0);

    await mount(page, A, '#a', { name: 'Grace' });
    await expect(a.locator('.greeting')).toHaveCSS('color', PRIMARY);
    await a.getByRole('button', { name: 'Show card' }).click();
    await expect(a.getByRole('region', { name: 'Catalog card' })).toHaveCSS('border-top-color', PRIMARY);
    await expect(page.locator('style[data-mfe]')).toHaveCount(2);
  });

  test('two instances keep their own styles', async ({ page }) => {
    await mount(page, A, '#a', { name: 'Ada' });
    await mount(page, B, '#b', { name: 'Grace' });
    await expect(page.locator('#b').getByText('Hello, Grace')).toBeVisible();
    await expect(page.locator('style[data-mfe]')).toHaveCount(2);

    await unmount(page, A, '#a');
    await expect(page.locator('#a')).toBeEmpty();
    await expect(page.locator('style[data-mfe]')).toHaveCount(1);
    await expect(page.locator('#b .greeting')).toHaveCSS('color', PRIMARY);
  });

  test('unmount on a never-mounted container is a no-op', async ({ page }) => {
    const errors: Error[] = [];
    page.on('pageerror', (error) => errors.push(error));
    await unmount(page, A, '#never');
    expect(errors).toEqual([]);
  });
});
