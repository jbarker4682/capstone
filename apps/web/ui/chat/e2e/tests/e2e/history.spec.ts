import { checkA11y, expect, test, type Locator, type Page } from 'tools-test-e2e';
import { ask, fillExpense, newExpense, ofTotal, openChat, pagerOf, reopen, tableTotal, turnOf, type Expense } from './chat-page.ts';
import { componentOf, scriptedPlan } from './scripted-plan.ts';

// Spec 012 T033, US3 on the real stack: conversations reopened from the database, a turn whose data changed since,
// Refresh, and a row's edit history from its change records

const STALE = /^This data may have changed/;

/** Asks `prompt`, whose plan shows a Form, and submits `expense` through it; returns the turn's entry. */
async function submitExpense(page: Page, prompt: string, expense: Expense): Promise<Locator> {
  const form = componentOf(scriptedPlan(prompt), 'Form').title;
  const turn = await ask(page, prompt);
  const fields = turn.getByRole('form', { name: form });
  await fillExpense(page, fields, expense);
  await fields.getByRole('button', { name: 'Submit' }).click();
  await expect(turn.getByRole('article',{ name: form, exact: true }).getByRole('status')).toHaveText('Submitted.');
  return turn;
}

test('reopened conversations show each acted-on Form view-only: submitted with its values, or cancelled', async ({ page }) => {
  const submittedPrompt = 'Add an expense to reopen later';
  const cancelledPrompt = 'Start an expense to cancel and reopen';
  const [submitted, cancelled] = [scriptedPlan(submittedPrompt), scriptedPlan(cancelledPrompt)];
  const expense = newExpense();
  await openChat(page);
  await submitExpense(page, submittedPrompt, expense);
  await page.getByRole('button', { name: 'New Chat', exact: true }).click();
  const cancelForm = componentOf(cancelled, 'Form').title;
  const cancelling = await ask(page, cancelledPrompt);
  await cancelling.getByRole('form', { name: cancelForm }).getByRole('button', { name: 'Cancel' }).click();
  await expect(cancelling.getByRole('article',{ name: cancelForm, exact: true }).getByRole('status')).toHaveText('Cancelled.');

  await reopen(page, submitted.title);
  const sent = turnOf(page, submittedPrompt).getByRole('article',{ name: componentOf(submitted, 'Form').title, exact: true });
  await expect(sent.getByRole('status')).toHaveText('Submitted.');
  await expect(sent.getByRole('definition').filter({ hasText: expense.description })).toBeVisible();
  await expect(sent.getByRole('textbox')).toHaveCount(0);
  await expect(sent.getByRole('button')).toHaveCount(0);
  expect(await checkA11y(page)).toHaveNoViolations();

  await reopen(page, cancelled.title);
  const dropped = turnOf(page, cancelledPrompt).getByRole('article',{ name: cancelForm, exact: true });
  await expect(dropped.getByRole('status')).toHaveText('Cancelled.');
  await expect(dropped.getByRole('button')).toHaveCount(0);
});

test('a reopened turn whose data changed since says so, and Refresh brings it up to date', async ({ page }) => {
  const first = 'Show my expenses before adding one';
  const plan = scriptedPlan(first);
  const table = componentOf(plan, 'DataTable').title;
  await openChat(page);
  const before = await tableTotal(await ask(page, first), table);
  // A later turn in the same conversation adds an expense after the first turn's data was read
  await submitExpense(page, 'Add one more expense', newExpense());

  await reopen(page, plan.title);
  const stale = turnOf(page, first);
  await expect(stale.getByText(STALE)).toBeVisible();
  await expect(pagerOf(stale, table)).toContainText(ofTotal(before));
  await stale.getByRole('button', { name: 'Refresh' }).click();
  await expect(stale.getByText(STALE)).toHaveCount(0);
  await expect(pagerOf(stale, table)).toContainText(ofTotal(before + 1));
  expect(await checkA11y(page)).toHaveNoViolations();
});

test("selecting a row shows its edit history, starting with when and by whom it was created", async ({ page }) => {
  const prompt = 'Add an expense and read its history';
  const table = componentOf(scriptedPlan(prompt), 'DataTable').title;
  const expense = newExpense();
  await openChat(page);
  const turn = await submitExpense(page, prompt, expense);

  await turn.getByRole('textbox', { name: 'Filter rows' }).fill(expense.description);
  await turn.getByRole('grid', { name: table }).getByRole('row').filter({ hasText: expense.description }).click();
  const history = turn.getByRole('group', { name: `${table}: selected row`, exact: true }).getByRole('list', { name: 'Edit history' });
  await expect(history.getByRole('listitem').first()).toContainText(/^Created /);
  expect(await checkA11y(page)).toHaveNoViolations();
});
