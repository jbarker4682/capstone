import { checkA11y, expect, test, type Page } from 'tools-test-e2e';

// The smoke test's page check for a site without the sign-in gate (no `auth` in registry.json): the local test CDN
// (host-e2e:smoke-local). The host renders home without errors or WCAG 2.2 AA violations (spec 013 US3 scenario 3,
// SC-003, T028). The live site carries `auth`, so it runs signed-out.spec.ts instead (playwright.smoke.config.ts).
// The chat page is not checked here: this run's chat API has no database, and the local sign-in option looks the
// acting person up in it before every protected route (#323); chat-e2e's app.spec.ts checks the page on a real one.

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  return errors;
}

test('the host renders home without errors or violations', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/capstone');
  await expect(page).toHaveTitle('Home · Capstone');
  expect(await checkA11y(page)).toHaveNoViolations();
  expect(errors).toEqual([]);
});
