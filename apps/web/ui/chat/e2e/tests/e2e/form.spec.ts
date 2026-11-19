import { checkA11y, expect, test } from 'tools-test-e2e';
import { ask, cardValueOf, conversationId, fillExpense, newExpense, ofTotal, openChat, pagerOf, tableTotal } from './chat-page.ts';
import { at, componentOf, scriptedPlan } from './scripted-plan.ts';

// Spec 012 T033, US2 on the real stack: a Form for the published addExpense action, sent through POST /actions and
// the unit of work, with the table and card beside it brought up to date in the same turn

test('submitting the Form saves the expense: the Form shows what was sent, the table and card count it', async ({ page }) => {
  const prompt = 'Add an expense';
  const plan = scriptedPlan(prompt);
  const [form, table, card] = [componentOf(plan, 'Form'), componentOf(plan, 'DataTable'), componentOf(plan, 'Card')];
  await openChat(page);
  const turn = await ask(page, prompt);
  const before = await tableTotal(turn, table.title);
  const expense = newExpense();

  const fields = turn.getByRole('form', { name: form.title });
  await fillExpense(page, fields, expense);
  expect(await checkA11y(page)).toHaveNoViolations();
  await fields.getByRole('button', { name: 'Submit' }).click();

  const sent = turn.getByRole('article', { name: form.title, exact: true });
  await expect(sent.getByRole('status')).toHaveText('Submitted.');
  await expect(sent.getByRole('definition').filter({ hasText: expense.description })).toBeVisible();
  await expect(pagerOf(turn, table.title)).toContainText(ofTotal(before + 1));
  await expect(cardValueOf(turn, card.title)).toHaveText(String(before + 1));
  expect(await checkA11y(page)).toHaveNoViolations();
});

test('cancelling an untouched Form saves nothing and says so', async ({ page }) => {
  const prompt = 'Start an expense, then cancel it';
  const plan = scriptedPlan(prompt);
  const [form, table] = [componentOf(plan, 'Form'), componentOf(plan, 'DataTable')];
  await openChat(page);
  const turn = await ask(page, prompt);
  const before = await tableTotal(turn, table.title);

  await turn.getByRole('form', { name: form.title }).getByRole('button', { name: 'Cancel' }).click();
  await expect(turn.getByRole('article', { name: form.title, exact: true }).getByRole('status')).toHaveText('Cancelled.');
  await expect(pagerOf(turn, table.title)).toContainText(ofTotal(before));
  expect(await checkA11y(page)).toHaveNoViolations();
});

test('a Form completed elsewhere first is refused: the page says so and offers no second try', async ({ page }) => {
  const prompt = 'Add an expense another tab completes';
  const form = componentOf(scriptedPlan(prompt), 'Form');
  await openChat(page);
  const turn = await ask(page, prompt);

  // Another tab cancels the same Form first, through the same API the page calls
  const opened = await page.request.get(`/api/chat/conversations/${await conversationId(page)}`);
  expect(opened.status()).toBe(200);
  const surfaceId = at(await opened.json(), 'turns', 0, 'id');
  const cancelled = await page.request.post('/api/chat/actions', {
    data: { action: { name: form.action, kind: 'cancel', surfaceId, sourceComponentId: form.id, timestamp: new Date().toISOString(), context: {} } },
  });
  expect(cancelled.status()).toBe(200);

  const fields = turn.getByRole('form', { name: form.title });
  await fillExpense(page, fields, newExpense());
  await fields.getByRole('button', { name: 'Submit' }).click();
  await expect(turn.getByRole('article', { name: form.title, exact: true }).getByRole('status')).toContainText('This form was already completed.');
  await expect(fields.getByRole('button', { name: 'Submit' })).toBeDisabled();
  await expect(fields.getByRole('button', { name: 'Cancel' })).toBeDisabled();
  expect(await checkA11y(page)).toHaveNoViolations();
});
