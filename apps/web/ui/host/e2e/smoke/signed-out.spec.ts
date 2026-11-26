import { expect, test } from 'tools-test-e2e';

// The smoke test's checks for a site with the sign-in gate (`auth` in registry.json): the live site after a release
// (deploy.yml). A visitor without a session never sees the workspace: the host hands them to the sign-in page, and the
// chat API refuses them (spec 014 Phases 3 and 4). The sign-in page belongs to the provider, so it is neither named nor
// checked for accessibility here; the local test CDN has no `auth` and runs workspace.spec.ts instead
// (playwright.smoke.config.ts).

for (const path of ['/capstone', '/capstone/chat']) {
  test(`${path} without a session leaves the host for the sign-in page`, async ({ page, baseURL }) => {
    const host = new URL(baseURL ?? '').origin;
    await page.goto(path);
    await page.waitForURL((url) => url.origin !== host);
  });
}

test('the chat API refuses a caller without a session', async ({ request }) => {
  const response = await request.get('/api/chat/me');
  expect(response.status()).toBe(401);
});
