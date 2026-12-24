import { checkA11y, expect, test, type Page } from 'tools-test-e2e';

const DSS = '/capstone/design-system';
const DSS_MANIFEST = '**/design-system-sample-app/0.0.2/mf-manifest.json';
const NAV_MANIFEST = '**/nav-sample/0.0.1/mf-manifest.json';

const containers = (page: Page) => page.locator('[data-mfe-container]');
// The host's own alerts: the Design system page shows a sample error alert inside its container (#325)
const alert = (page: Page) => page.locator('[role="alert"]:not([data-mfe-container] [role="alert"])');
const navLink = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Workspace' }).getByRole('link', { name });

async function showsDss(page: Page): Promise<void> {
  await expect(containers(page).getByText(`Mounted at ${DSS} (path ${DSS})`, { exact: true })).toBeVisible();
}

async function showsEntryError(page: Page, name: string, reason?: string): Promise<void> {
  await expect(alert(page).getByRole('heading', { name: `${name} could not be shown` })).toBeVisible();
  if (reason) {await expect(alert(page)).toContainText(reason);}
  await expect(alert(page).getByRole('button', { name: 'Try again' })).toBeVisible();
  await expect(containers(page)).toHaveCount(0);
}

async function showsSiteError(page: Page, reason: string): Promise<void> {
  await expect(alert(page).getByRole('heading', { name: 'The site could not be loaded' })).toBeVisible();
  await expect(alert(page)).toContainText(reason);
}

test.describe('failures are contained', () => {
  // release refuses a registry pointing at unpublished bundles, so an unreachable bundle is simulated per test
  test('a bundle that cannot be loaded shows an error naming the app', async ({ page }) => {
    await page.route(NAV_MANIFEST, (route) => route.fulfill({ status: 404 }));
    await page.goto('/capstone/nav');
    await showsEntryError(page, 'Nav sample');
    expect(await checkA11y(page)).toHaveNoViolations();
  });

  test('a module without the contract shows the contract problem and mounts nothing', async ({ page }) => {
    await page.goto('/capstone/no-unmount');
    await showsEntryError(page, 'No unmount', 'No unmount does not export mount and unmount');
  });

  test('a mount that throws is replaced by the error view, cleaned up, and navigation still works', async ({ page }) => {
    await page.goto('/capstone/throws-on-mount');
    await showsEntryError(page, 'Throws on mount', 'throws-on-mount: mount failed');
    expect(await page.evaluate(() => window.__throwsOnMountUnmounts)).toBe(1);

    await navLink(page, 'Design system sample').click();
    await showsDss(page);
    await expect(alert(page)).toHaveCount(0);
  });

  test('a fatal error reported through onError replaces the app with the error view', async ({ page }) => {
    await page.goto('/capstone/reports-error');
    await containers(page).getByRole('button', { name: 'Report error' }).click();
    await showsEntryError(page, 'Reports error', 'reports-error: fatal');
  });

  test('an unmount that throws does not block leaving the app', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error') {errors.push(message.text());}
    });

    await page.goto('/capstone/throws-on-unmount');
    await expect(containers(page)).toHaveText('throws-on-unmount mounted');

    await navLink(page, 'Design system sample').click();
    await showsDss(page);
    await expect(alert(page)).toHaveCount(0);
    expect(errors.some((text) => text.startsWith('Throws on unmount: unmount failed'))).toBe(true);
  });

  test('"Try again" loads the app once its bundle is reachable', async ({ page }) => {
    await page.route(DSS_MANIFEST, (route) => route.abort());
    await page.goto(DSS);
    await showsEntryError(page, 'Design system sample');

    await page.unroute(DSS_MANIFEST);
    await alert(page).getByRole('button', { name: 'Try again' }).click();
    await showsDss(page);
  });

  test('after a failing app, a healthy one loads normally', async ({ page }) => {
    await page.route(NAV_MANIFEST, (route) => route.fulfill({ status: 404 }));
    await page.goto('/capstone/nav');
    await showsEntryError(page, 'Nav sample');

    await navLink(page, 'Design system sample').click();
    await showsDss(page);
  });

  test('a load that takes longer than 10 seconds becomes an error', async ({ page }) => {
    // The test's clock, not real waiting, moves the host's timeout; the manifest is never answered
    await page.clock.install();
    await page.route(NAV_MANIFEST, () => {});

    await page.goto('/capstone/nav');
    await expect(page.getByRole('status')).toHaveText('Loading Nav sample…');

    await page.clock.runFor(10_000);
    await showsEntryError(page, 'Nav sample', 'Nav sample took longer than 10 seconds to load');
  });
});

test.describe('registry failures show a site error', () => {
  test('an unreachable registry', async ({ page }) => {
    await page.route('**/registry.json', (route) => route.fulfill({ status: 500 }));
    await page.goto('/capstone');
    await showsSiteError(page, 'registry: could not load /registry.json (HTTP 500)');
    expect(await checkA11y(page)).toHaveNoViolations();
  });

  test('an invalid registry', async ({ page }) => {
    const entry = { id: 'twice', name: 'Twice', location: '/twice/0.0.1/' };
    await page.route('**/registry.json', (route) =>
      route.fulfill({
        json: {
          version: 1,
          entries: [
            { ...entry, path: '/capstone/one' },
            { ...entry, path: '/capstone/two' },
          ],
        },
      }),
    );
    await page.goto('/capstone');
    await showsSiteError(page, "registry: duplicate id 'twice'");
  });

  test('a page without a registry URL, with no unhandled error', async ({ page }) => {
    const pageErrors: Error[] = [];
    page.on('pageerror', (error) => pageErrors.push(error));
    await page.route('**/capstone', async (route) => {
      const response = await route.fetch();
      const body = (await response.text()).replace(/<meta name="mfe-registry"[^>]*>/, '');
      await route.fulfill({ response, body });
    });

    await page.goto('/capstone');
    await showsSiteError(page, 'registry: the page has no <meta name="mfe-registry"> URL');
    expect(pageErrors).toEqual([]);
  });
});
