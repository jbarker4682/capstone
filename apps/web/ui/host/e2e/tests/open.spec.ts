import { checkA11y, expect, test } from 'tools-test-e2e';

const SAMPLE = '/capstone/design-system';
const SAMPLE_MANIFEST = '**/design-system-sample-app/0.0.2/mf-manifest.json';

test.describe('open a micro-frontend by URL', () => {
  test('a deep link mounts the owning micro-frontend with its base path and the full path', async ({ page }) => {
    await page.goto(`${SAMPLE}/deep/link`);

    const container = page.locator('[data-mfe-container]');
    await expect(container.getByText(`Mounted at ${SAMPLE} (path ${SAMPLE}/deep/link)`, { exact: true })).toBeVisible();
    await expect(page).toHaveTitle('Design system sample · Capstone');
    // The page's h1 is the micro-frontend's own: the host adds none around it
    await expect(page.locator('main h1:not([data-mfe-container] h1)')).toHaveCount(0);
    expect(await checkA11y(page)).toHaveNoViolations();
  });

  test('the site root opens the first entry, its tab current', async ({ page }) => {
    await page.goto('/capstone');

    await expect(page).toHaveURL(SAMPLE);
    await expect(page.locator('[data-mfe-container]').getByText(`Mounted at ${SAMPLE} (path ${SAMPLE})`, { exact: true })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Workspace' }).getByRole('link', { name: 'Design system sample' })).toHaveAttribute('aria-current', 'page');
    await expect(page).toHaveTitle('Design system sample · Capstone');
    expect(await checkA11y(page)).toHaveNoViolations();
  });

  test('a tab opens its entry and moves focus to the main area', async ({ page }) => {
    await page.goto(SAMPLE);
    await page.getByRole('navigation', { name: 'Workspace' }).getByRole('link', { name: 'Nav sample' }).click();

    await expect(page).toHaveURL('/capstone/nav');
    await expect(page.getByRole('main')).toBeFocused();
  });

  test('a path no entry owns shows not found and loads no micro-frontend', async ({ page }) => {
    const manifests: string[] = [];
    page.on('request', (request) => {
      if (request.url().endsWith('/mf-manifest.json')) {manifests.push(request.url());}
    });

    await page.goto('/capstone/nope');

    await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Go to home' })).toHaveAttribute('href', '/capstone');
    await expect(page).toHaveTitle('Page not found · Capstone');
    expect(await checkA11y(page)).toHaveNoViolations();
    expect(manifests).toEqual([]);
  });

  test('loading is announced until the micro-frontend renders', async ({ page }) => {
    // The test, not a timer, decides when the manifest arrives
    let release: () => void = () => {};
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(SAMPLE_MANIFEST, async (route) => {
      await released;
      await route.continue();
    });

    await page.goto(SAMPLE);
    await expect(page.getByRole('status')).toHaveText('Loading Design system sample…');

    release();
    await expect(page.locator('[data-mfe-container]').getByText(`Mounted at ${SAMPLE} (path ${SAMPLE})`, { exact: true })).toBeVisible();
    // The host's own status: the page shows sample statuses inside its container (#325)
    await expect(page.locator('[role="status"]:not([data-mfe-container] [role="status"])')).toHaveCount(0);
  });

  test('the Design system page shows every sample, and its table sorts, filters and pages, with no violations', async ({ page }) => {
    await page.goto(SAMPLE);
    const container = page.locator('[data-mfe-container]');
    await expect(container.getByRole('form', { name: 'Sample form' })).toBeVisible();
    await expect(container.getByRole('button', { name: /Design system \(every page, saved in this browser\)/ })).toBeVisible();

    const table = container.getByRole('grid', { name: 'Mock records, 24 rows' });
    const pages = container.getByRole('group', { name: 'Mock records, 24 rows pages' });
    await expect(pages).toContainText('1-5 of 24 records');
    await expect(table.getByRole('row', { selected: true })).toContainText('Item bravo');
    expect(await checkA11y(page)).toHaveNoViolations();

    await pages.getByRole('button', { name: 'Next page' }).click();
    await expect(pages).toContainText('6-10 of 24 records');

    await container.getByRole('textbox', { name: 'Filter rows' }).fill('bravo');
    // One page left: the count says how many rows the filter hides, and the page buttons go
    await expect(pages).toContainText('1-1 of 1 record (filtered from 24)');
    await expect(pages.getByRole('button')).toHaveCount(0);
    await expect(table.getByRole('row')).toHaveCount(2);
  });
});
