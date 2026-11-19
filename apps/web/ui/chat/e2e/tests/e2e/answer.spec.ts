import { checkA11y, expect, test } from 'tools-test-e2e';
import { cardValueOf, openChat, tableTotal, turnOf } from './chat-page.ts';
import { componentOf, scriptedPlan } from './scripted-plan.ts';

// Spec 012 T033, US1 on the real stack: the page reaches the chat service only through the registry's config.apiUrl
// (US6 scenario 1), the answer streams over SSE through the test CDN, and its figures come from the database

const PROMPT = 'Show my expenses';

test('a question shows its progress, then a table and a card whose figures agree', async ({ page }) => {
  const plan = scriptedPlan(PROMPT);
  const table = componentOf(plan, 'DataTable').title;
  const card = componentOf(plan, 'Card').title;
  await openChat(page);

  const box = page.getByRole('textbox', { name: 'Your question' });
  await box.fill(PROMPT);
  await page.getByRole('button', { name: 'Ask' }).click();
  // The fake model's first reply waits, so the progress the stream sends can be seen
  const turn = turnOf(page, PROMPT);
  await expect(turn.getByRole('progressbar', { name: 'Thinking' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ask' })).toBeDisabled();

  await expect(turn.getByRole('grid', { name: table })).toBeVisible();
  await expect(box).toHaveValue('');
  const total = await tableTotal(turn, table);
  expect(total).toBeGreaterThan(0);
  await expect(cardValueOf(turn, card)).toHaveText(String(total));
  expect(await checkA11y(page)).toHaveNoViolations();
});
