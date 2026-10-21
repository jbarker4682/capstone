import { checkA11y, expect, test, type Page } from 'tools-test-e2e';

const DSS = '/capstone/design-system';
const NAV = '/capstone/nav';

const containers = (page: Page) => page.locator('[data-mfe-container]');
const navLink = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Micro-frontends' }).getByRole('link', { name });

interface Manifest {
  shared: { name: string; assets: { js: { async: string[]; sync: string[] } } }[];
}

/** An app's own copies of its shared libraries, as listed in its federation manifest. */
async function ownSharedFiles(page: Page, location: string): Promise<string[]> {
  const manifest = (await (await page.request.get(`${location}mf-manifest.json`)).json()) as Manifest;
  return manifest.shared.flatMap(({ assets }) => [...assets.js.async, ...assets.js.sync].map((file) => `${location}${file}`));
}

// The design system tags each bundle's styles with its own instance id; the host frame's styles have another
async function dssInstance(page: Page): Promise<string> {
  const instance = await containers(page).locator('[data-ds]').first().getAttribute('data-ds');
  if (!instance) throw new Error('the design-system sample rendered no design-system root');
  return instance;
}

function accent(page: Page): Promise<string> {
  return containers(page)
    .locator('[data-ds]')
    .first()
    .evaluate((root) => getComputedStyle(root).getPropertyValue('--ds-theme-accent').trim());
}

test.describe('shared libraries', () => {
  test('two apps sharing React with the host do not download their own copy', async ({ page }) => {
    const requested: string[] = [];
    page.on('request', (request) => requested.push(new URL(request.url()).pathname));

    await page.goto(DSS);
    await expect(containers(page).getByText(`Base path: ${DSS}`, { exact: true })).toBeVisible();
    await navLink(page, 'Nav sample').click();
    await expect(containers(page).getByText(`Path: ${NAV}`, { exact: true })).toBeVisible();

    const own = [
      ...(await ownSharedFiles(page, '/design-system-sample-app/0.0.1/')),
      ...(await ownSharedFiles(page, '/nav-sample/0.0.1/')),
    ];
    expect(own.length).toBeGreaterThan(0);
    expect(requested.filter((path) => own.includes(path))).toEqual([]);
  });
});

test.describe('the design-system sample keeps its behavior in the host', () => {
  test('without a theme it follows the user preference', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto(DSS);
    await expect(containers(page).getByRole('textbox', { name: 'Name' })).toBeVisible();
    const light = await accent(page);

    await page.emulateMedia({ colorScheme: 'dark' });
    expect(await accent(page)).not.toBe(light);
  });

  test('the lazy form loads on use and its popover stays inside the container', async ({ page }) => {
    const chunks: string[] = [];
    page.on('request', (request) => {
      if (request.url().includes('/chunks/form-')) chunks.push(request.url());
    });

    await page.goto(DSS);
    await expect(containers(page).getByRole('textbox', { name: 'Name' })).toBeVisible();
    expect(chunks).toEqual([]);

    await containers(page).getByRole('button', { name: 'Show form' }).click();
    await expect(containers(page).getByRole('form', { name: 'Preferences' })).toBeVisible();
    expect(chunks).toHaveLength(1);

    await containers(page).getByRole('button', { name: /Fruit/ }).click();
    const listbox = page.getByRole('listbox');
    await expect(listbox).toBeVisible();
    expect(await listbox.evaluate((element) => element.closest('[data-mfe-container] [data-ds-portal]') !== null)).toBe(true);
    expect(await checkA11y(page)).toHaveNoViolations();
  });

  test('leaving it removes all of its styles', async ({ page }) => {
    await page.goto(DSS);
    await containers(page).getByRole('button', { name: 'Show form' }).click();
    await expect(containers(page).getByRole('form', { name: 'Preferences' })).toBeVisible();
    const styles = page.locator(`style[data-ds-style^="${await dssInstance(page)}:"]`);
    expect(await styles.count()).toBeGreaterThan(0);

    await navLink(page, 'Nav sample').click();
    await expect(containers(page).getByText(`Path: ${NAV}`, { exact: true })).toBeVisible();
    await expect(styles).toHaveCount(0);
  });
});
