import { checkA11y, expect, test } from 'tools-test-e2e';

const SAMPLE = '/capstone/design-system';
const SAMPLE_MANIFEST = '**/design-system-sample-app/0.0.1/mf-manifest.json';

test.describe('open a micro-frontend by URL', () => {
  test('a deep link mounts the owning micro-frontend with its base path and the full path', async ({ page }) => {
    await page.goto(`${SAMPLE}/deep/link`);

    const container = page.locator('[data-mfe-container]');
    await expect(container.getByText(`Base path: ${SAMPLE}`, { exact: true })).toBeVisible();
    await expect(container.getByText(`Path: ${SAMPLE}/deep/link`, { exact: true })).toBeVisible();
    await expect(page).toHaveTitle('Design system sample · Capstone');
    expect(await checkA11y(page)).toHaveNoViolations();
  });

  test('home lists the registered micro-frontends', async ({ page }) => {
    await page.goto('/capstone');

    const main = page.getByRole('main');
    await expect(main.getByRole('heading', { name: 'Micro-frontends' })).toBeVisible();
    await expect(main.getByRole('link', { name: 'Design system sample' })).toHaveAttribute('href', SAMPLE);
    await expect(page).toHaveTitle('Home · Capstone');
    expect(await checkA11y(page)).toHaveNoViolations();
  });

  test('opening an entry from home shows it and moves focus to the main area', async ({ page }) => {
    await page.goto('/capstone');
    await page.getByRole('main').getByRole('link', { name: 'Design system sample' }).click();

    await expect(page.locator('[data-mfe-container]').getByText(`Path: ${SAMPLE}`, { exact: true })).toBeVisible();
    await expect(page).toHaveURL(SAMPLE);
    await expect(page.getByRole('main')).toBeFocused();
  });

  test('a path no entry owns shows not found and loads no micro-frontend', async ({ page }) => {
    const manifests: string[] = [];
    page.on('request', (request) => {
      if (request.url().endsWith('/mf-manifest.json')) manifests.push(request.url());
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
    await expect(page.locator('[data-mfe-container]').getByText(`Path: ${SAMPLE}`, { exact: true })).toBeVisible();
    await expect(page.getByRole('status')).toHaveCount(0);
  });
});
