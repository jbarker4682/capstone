import { checkA11y, expect, test, type Page } from 'tools-test-e2e';

// The tab's name, from the registry, and the page's own h1 for a new chat: the welcome's greeting for the browser's
// part of the day, naming the seeded local developer (iam-data's persona seed, first name "Local"), whom the chat
// service acts as with AUTH_MODE=local
const TITLE = "Chat";
const HEADING = /^Good (morning|afternoon|evening), Local$/;
const PATH = '/capstone/chat';

const mounted = (page: Page) => page.locator('[data-mfe-container]');

// Switching tabs unmounts the previous app: host-e2e's navigation.spec.ts owns that (AGENTS.md section 1)
test('the site opens on the chat tab through the host, with no accessibility violations', async ({ page }) => {
  await page.goto('/capstone');
  await expect(page).toHaveURL(PATH);
  await expect(page.getByRole('navigation', { name: 'Workspace' }).getByRole('link', { name: TITLE })).toHaveAttribute('aria-current', 'page');
  await expect(mounted(page).getByRole('heading', { level: 1, name: HEADING })).toBeVisible();
  expect(await checkA11y(page)).toHaveNoViolations();
});
