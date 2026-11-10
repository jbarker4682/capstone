import { checkA11y, expect, test, type Page } from 'tools-test-e2e';

const DSS = '/capstone/design-system';
const NAV = '/capstone/nav';
const NAV_MANIFEST = '**/nav-sample/0.0.1/mf-manifest.json';

const containers = (page: Page) => page.locator('[data-mfe-container]');
const mounts = (page: Page) => page.evaluate(() => window.__mounts);
const navLink = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Micro-frontends' }).getByRole('link', { name });

async function showsDss(page: Page): Promise<void> {
  await expect(containers(page).getByText(`Base path: ${DSS}`, { exact: true })).toBeVisible();
}

async function showsNav(page: Page, path: string): Promise<void> {
  await expect(containers(page).getByText(`Path: ${path}`, { exact: true })).toBeVisible();
}

// The design system tags each bundle's styles with its own instance id; the host frame's styles have another
async function dssStyles(page: Page) {
  const instance = await containers(page).locator('[data-ds]').first().getAttribute('data-ds');
  if (!instance) throw new Error('the design-system sample rendered no design-system root');
  return page.locator(`style[data-ds-style^="${instance}:"]`);
}

test.describe('links and history', () => {
  test("the entry's registry config reaches mount", async ({ page }) => {
    await page.goto(NAV);
    await showsNav(page, NAV);
    await expect(containers(page).getByText('Config: {"greeting":"hello"}', { exact: true })).toBeVisible();
  });

  test('switching apps unmounts the previous one completely; back and forward follow', async ({ page }) => {
    await page.goto(DSS);
    await showsDss(page);
    const styles = await dssStyles(page);
    expect(await styles.count()).toBeGreaterThan(0);

    await navLink(page, 'Nav sample').click();
    await showsNav(page, NAV);
    await expect(containers(page)).toHaveCount(1);
    await expect(styles).toHaveCount(0);
    expect(await mounts(page)).toBe(1);
    expect(await checkA11y(page)).toHaveNoViolations();

    await page.goBack();
    await showsDss(page);
    await expect(page).toHaveURL(DSS);
    await expect(containers(page)).toHaveCount(1);

    await page.goForward();
    await showsNav(page, NAV);
    await expect(page).toHaveURL(NAV);
    expect(await mounts(page)).toBe(2);
  });

  test("an app's own navigation and back within it do not remount it", async ({ page }) => {
    await page.goto(NAV);
    await showsNav(page, NAV);

    await containers(page).getByRole('link', { name: 'Inner page' }).click();
    await showsNav(page, `${NAV}/inner`);
    await expect(page).toHaveURL(`${NAV}/inner`);

    await page.goBack();
    await showsNav(page, NAV);
    await expect(page).toHaveURL(NAV);
    expect(await mounts(page)).toBe(1);
  });

  test("an app's navigate call switches apps and is recorded in history", async ({ page }) => {
    await page.goto(NAV);
    await containers(page).getByRole('button', { name: 'Go to design system' }).click();
    await showsDss(page);
    await expect(page).toHaveURL(DSS);

    await page.goBack();
    await showsNav(page, NAV);
  });

  test('returning to an app does not download it again', async ({ page }) => {
    const manifests: string[] = [];
    page.on('request', (request) => {
      if (request.url().endsWith('/mf-manifest.json')) manifests.push(new URL(request.url()).pathname);
    });

    await page.goto(NAV);
    await showsNav(page, NAV);
    await navLink(page, 'Design system sample').click();
    await showsDss(page);
    await navLink(page, 'Nav sample').click();
    await showsNav(page, NAV);
    await navLink(page, 'Design system sample').click();
    await showsDss(page);

    expect([...manifests].sort()).toEqual([
      '/design-system-sample-app/0.0.1/mf-manifest.json',
      '/nav-sample/0.0.1/mf-manifest.json',
    ]);
  });

  for (const intent of ['hover', 'focus'] as const) {
    test(`a link starts downloading its app on ${intent} without mounting it`, async ({ page }) => {
      await page.goto('/capstone');
      const link = page.getByRole('main').getByRole('link', { name: 'Nav sample' });
      const requested = page.waitForRequest(NAV_MANIFEST);

      await (intent === 'hover' ? link.hover() : link.focus());
      await requested;

      await expect(page).toHaveURL('/capstone');
      await expect(containers(page)).toHaveCount(0);
      expect(await mounts(page)).toBeUndefined();
    });
  }

  test('only the latest of overlapping navigations mounts', async ({ page }) => {
    // The test, not a timer, decides when the superseded app's manifest arrives
    let release: () => void = () => {};
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(NAV_MANIFEST, async (route) => {
      await released;
      await route.continue();
    });

    await page.goto('/capstone');
    await navLink(page, 'Nav sample').click();
    await navLink(page, 'Design system sample').click();
    await showsDss(page);

    release();
    // Opening it now reuses the superseded load; had that load mounted, this would be the second mount
    await navLink(page, 'Nav sample').click();
    await showsNav(page, NAV);
    await expect(containers(page)).toHaveCount(1);
    expect(await mounts(page)).toBe(1);
  });
});
