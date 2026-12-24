import { readFileSync, readdirSync } from 'node:fs';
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

const output = resolve(import.meta.dirname, '../../../../../dist/libs/design-system/fixtures/sample-app');
const A = '/mfe/a/';
const B = '/mfe/b/';
// Class names of components used only by the lazy form
const FORM_ONLY = ['ds-select-trigger', 'ds-checkbox', 'ds-radio', 'ds-switch'];

function mount(page: Page, base: string, selector: string, props: Record<string, unknown> = {}): Promise<void> {
  return page.evaluate(([b, s, p]) => window.capstone.mount(b, s, p), [base, selector, props] as const);
}

function unmount(page: Page, base: string, selector: string): Promise<void> {
  return page.evaluate(([b, s]) => window.capstone.unmount(b, s), [base, selector] as const);
}

// A theme is the set of token values on the micro-frontend's root
function accent(page: Page, selector: string): Promise<string> {
  return page
    .locator(`${selector} [data-ds]`)
    .first()
    .evaluate((root) => getComputedStyle(root).getPropertyValue('--ds-theme-accent').trim());
}

async function instanceOf(page: Page, selector: string): Promise<string> {
  const id = await page.locator(`${selector} [data-ds]`).first().getAttribute('data-ds');
  if (!id) {throw new Error(`no design-system root in ${selector}`);}
  return id;
}

function stylesOf(page: Page, instance: string) {
  return page.locator(`style[data-ds-style^="${instance}:"]`);
}

test('emits JavaScript plus federation metadata, with the lazy form as its own chunk', () => {
  const files = readdirSync(output, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(output, join(entry.parentPath, entry.name)));
  expect(files).toContain('main.js');
  expect(files).toContain('remoteEntry.js');
  // Our output rule: nothing but JavaScript and the federation metadata tools-build allows
  const ALLOWED = ['.vite/manifest.json', 'mf-manifest.json', 'mf-stats.json'];
  expect(files.filter((file) => !file.endsWith('.js') && !ALLOWED.includes(file))).toEqual([]);
  expect(files.some((file) => /^chunks\/form-[\w-]+\.js$/.test(file))).toBe(true);
});

// A named group loads its own chunk plus automatic chunks holding modules only it uses
test('components used only by the lazy form are not in the entry bundle', () => {
  const entry = readFileSync(join(output, 'main.js'), 'utf8');
  const lazy = readdirSync(join(output, 'chunks'))
    .map((file) => readFileSync(join(output, 'chunks', file), 'utf8'))
    .join('\n');
  for (const marker of FORM_ONLY) {
    expect(entry, marker).not.toContain(marker);
    expect(lazy, marker).toContain(marker);
  }
});

test.describe('in the shell', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/capstone');
  });

  test('two instances keep their own theme and styles; unmount removes only its own', async ({ page }) => {
    await mount(page, A, '#a', { theme: 'light' });
    await mount(page, B, '#b', { theme: 'dark' });
    await expect(page.locator('#b').getByRole('textbox', { name: 'Name' })).toBeVisible();
    expect(await accent(page, '#a')).not.toBe(await accent(page, '#b'));

    const a = await instanceOf(page, '#a');
    const b = await instanceOf(page, '#b');
    expect(a).not.toBe(b);
    await expect(stylesOf(page, a)).not.toHaveCount(0);
    await expect(stylesOf(page, b)).not.toHaveCount(0);
    expect(await checkA11y(page)).toHaveNoViolations();

    const bStyles = await stylesOf(page, b).count();
    await unmount(page, A, '#a');
    await expect(page.locator('#a')).toBeEmpty();
    await expect(stylesOf(page, a)).toHaveCount(0);
    await expect(stylesOf(page, b)).toHaveCount(bStyles);

    await mount(page, A, '#a', { theme: 'light' });
    await expect(page.locator('#a').getByRole('textbox', { name: 'Name' })).toBeVisible();
    await expect(stylesOf(page, a)).not.toHaveCount(0);
  });

  test('the lazy form loads on use, keeps its popover inside the container, and is cleaned up', async ({ page }) => {
    // Federation loads start-up code from chunks/ too, so check what was loaded, not where from
    const scripts: Promise<string>[] = [];
    const chunkRequests: string[] = [];
    page.on('response', (response) => {
      if (response.url().endsWith('.js')) {scripts.push(response.text());}
    });
    await mount(page, A, '#a', { theme: 'light' });
    const a = await instanceOf(page, '#a');
    const before = await stylesOf(page, a).count();
    const loaded = (await Promise.all(scripts)).join('\n');
    for (const marker of FORM_ONLY) {expect(loaded, marker).not.toContain(marker);}

    page.on('request', (request) => {
      if (request.url().includes('/chunks/')) {chunkRequests.push(request.url());}
    });

    const container = page.locator('#a');
    await container.getByRole('button', { name: 'Show form' }).click();
    await expect(container.getByRole('form', { name: 'Preferences' })).toBeVisible();
    expect(chunkRequests.some((url) => url.includes('/chunks/form-'))).toBe(true);
    expect(await stylesOf(page, a).count()).toBeGreaterThan(before);

    await container.getByRole('button', { name: /Fruit/ }).click();
    const listbox = page.getByRole('listbox');
    await expect(listbox).toBeVisible();
    expect(await listbox.evaluate((element) => element.closest('#a [data-ds-portal]') !== null)).toBe(true);
    expect(await checkA11y(page)).toHaveNoViolations();
    await page.keyboard.press('Escape');

    await unmount(page, A, '#a');
    await expect(stylesOf(page, a)).toHaveCount(0);
  });

  test('switching the theme updates in place without remounting', async ({ page }) => {
    await mount(page, A, '#a', { theme: 'light' });
    const name = page.locator('#a').getByRole('textbox', { name: 'Name' });
    await name.fill('Ada');
    const light = await accent(page, '#a');

    await mount(page, A, '#a', { theme: 'dark' });
    await expect(page.locator('#a [data-ds]')).toHaveAttribute('data-ds-theme', 'dark');
    await expect(name).toHaveValue('Ada');
    expect(await accent(page, '#a')).not.toBe(light);
  });

  test('without a theme the container follows the user preference', async ({ page }) => {
    await mount(page, B, '#b', { theme: 'dark' });
    const dark = await accent(page, '#b');
    await unmount(page, B, '#b');

    await page.emulateMedia({ colorScheme: 'dark' });
    await mount(page, A, '#a');
    await expect(page.locator('#a [data-ds]')).not.toHaveAttribute('data-ds-theme');
    expect(await accent(page, '#a')).toBe(dark);
  });
});
