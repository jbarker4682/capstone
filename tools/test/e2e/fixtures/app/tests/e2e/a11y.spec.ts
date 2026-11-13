import { checkA11y, expect, test } from '../../../../src/index.ts';

test('compliant page has no violations', async ({ page }) => {
  await page.goto('/');
  expect(await checkA11y(page)).toHaveNoViolations();
});

test('image without alt text fails naming image-alt', async ({ page }) => {
  await page.goto('/bad.html');
  const results = await checkA11y(page);
  expect(() => expect(results).toHaveNoViolations()).toThrow(/image-alt/);
});

// Same message prefix as tools-test-isolated: both use the matcher from tools-test-common.
test('unlabelled button fails naming button-name', async ({ page }) => {
  await page.goto('/unlabelled.html');
  const results = await checkA11y(page);
  expect(() => expect(results).toHaveNoViolations()).toThrow(/^expected no accessibility violations, found \d+:/);
  expect(() => expect(results).toHaveNoViolations()).toThrow(/button-name/);
});

// axe-core turns its WCAG 2.2 rules off by default; checkA11y turns target-size (SC 2.5.8) on.
test('links smaller than 24px fail naming target-size', async ({ page }) => {
  await page.goto('/small-target.html');
  const results = await checkA11y(page);
  expect(() => expect(results).toHaveNoViolations()).toThrow(/target-size/);
});
