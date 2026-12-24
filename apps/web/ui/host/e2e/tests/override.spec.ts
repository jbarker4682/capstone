import { checkA11y, expect, test, type Page } from 'tools-test-e2e';

const DSS = '/capstone/design-system';
const NAV = '/capstone/nav';
// Published by e2e-deploy but never registered
const OVERRIDE = '/design-system-sample-app/0.0.3/';

const containers = (page: Page) => page.locator('[data-mfe-container]');
const banner = (page: Page) => page.getByRole('complementary', { name: 'Developer overrides' });
const navLink = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Workspace' }).getByRole('link', { name });

test.describe('developer override', () => {
  test('an override replaces one entry location, is marked on the page until cleared, and Clear restores the registry', async ({ page }) => {
    const manifests: string[] = [];
    page.on('request', (request) => {
      const { pathname } = new URL(request.url());
      if (pathname.endsWith('/mf-manifest.json')) {manifests.push(pathname);}
    });

    await page.goto(`${DSS}?mfe-override=design-system-sample=${OVERRIDE}`);
    await expect(containers(page).getByText(`Mounted at ${DSS} (path ${DSS})`, { exact: true })).toBeVisible();
    await expect(banner(page)).toContainText(`Override active: design-system-sample → ${OVERRIDE}`);
    expect(manifests).toContain(`${OVERRIDE}mf-manifest.json`);
    expect(await checkA11y(page)).toHaveNoViolations();

    await navLink(page, 'Nav sample').click();
    await expect(containers(page).getByText(`Path: ${NAV}`, { exact: true })).toBeVisible();
    expect(manifests).toContain('/nav-sample/0.0.1/mf-manifest.json');

    await page.reload();
    await expect(banner(page)).toBeVisible();

    await banner(page).getByRole('button', { name: 'Clear' }).click();
    await expect(page).toHaveURL(NAV);
    await expect(containers(page).getByText(`Path: ${NAV}`, { exact: true })).toBeVisible();
    await expect(banner(page)).toHaveCount(0);

    manifests.length = 0;
    await navLink(page, 'Design system sample').click();
    await expect(containers(page).getByText(`Mounted at ${DSS} (path ${DSS})`, { exact: true })).toBeVisible();
    expect(manifests).toContain('/design-system-sample-app/0.0.2/mf-manifest.json');
    expect(manifests).not.toContain(`${OVERRIDE}mf-manifest.json`);
  });

  test('an overridden entry keeps its registry config', async ({ page }) => {
    await page.goto(`${NAV}?mfe-override=nav-sample=/nav-sample/0.0.1/`);
    await expect(banner(page)).toBeVisible();
    await expect(containers(page).getByText('Config: {"greeting":"hello"}', { exact: true })).toBeVisible();
  });
});
