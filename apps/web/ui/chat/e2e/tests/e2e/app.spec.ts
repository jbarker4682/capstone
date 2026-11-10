import { checkA11y, expect, test, type Page } from 'tools-test-e2e';

const TITLE = "Chat";
const PATH = '/capstone/chat';

const mounted = (page: Page) => page.locator('[data-mfe-container]');

test('opens from home through the host, has no accessibility violations, and unmounts when left', async ({ page }) => {
  await page.goto('/capstone');
  const link = page.getByRole('main').getByRole('link', { name: TITLE });
  await expect(link).toHaveAttribute('href', PATH);

  await link.click();
  const heading = mounted(page).getByRole('heading', { name: TITLE });
  await expect(heading).toBeVisible();
  expect(await checkA11y(page)).toHaveNoViolations();

  // Back stays inside the host's router, so the app is unmounted rather than the page reloaded
  await page.goBack();
  await expect(page).toHaveURL('/capstone');
  await expect(page.getByRole('heading', { name: 'Micro-frontends' })).toBeVisible();
  await expect(mounted(page)).toHaveCount(0);

  await page.goForward();
  await expect(heading).toBeVisible();
});
