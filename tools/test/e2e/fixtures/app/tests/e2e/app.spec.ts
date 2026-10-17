import { expect, test } from '../../../../src/index.ts';

test('button reacts to clicks', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Click me' }).click();
  await expect(page.getByRole('button', { name: 'Clicked' })).toBeVisible();
});
