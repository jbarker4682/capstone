import { randomInt, randomUUID } from 'node:crypto';
import { expect, type Locator, type Page } from 'tools-test-e2e';
import { TIME_ZONE } from './service-settings.ts';

// What a user does and sees in the chat, by role and accessible name, for the journeys the specs walk through

/** Opens the site through the host, as a user does; its first tab is the chat. */
export async function openChat(page: Page): Promise<void> {
  await page.goto('/capstone');
  await expect(page).toHaveURL('/capstone/chat');
  await expect(page.getByRole('textbox', { name: 'Your question' })).toBeVisible();
}

/** A turn's entry in the open conversation, by its prompt. */
export const turnOf = (page: Page, prompt: string): Locator =>
  page
    .getByRole('list', { name: 'Conversation' })
    .locator(':scope > li')
    .filter({ has: page.getByText(prompt, { exact: true }) });

/** Asks `prompt` and waits for its answer; returns the turn's entry. */
export async function ask(page: Page, prompt: string, options: { readonly timeout?: number } = {}): Promise<Locator> {
  const box = page.getByRole('textbox', { name: 'Your question' });
  await box.fill(prompt);
  await page.getByRole('button', { name: 'Ask' }).click();
  // The page clears the prompt box only once the answer has come
  await expect(box).toHaveValue('', options);
  return turnOf(page, prompt);
}

/** The open conversation's id, from the address the page moves to once a turn is answered. */
export async function conversationId(page: Page): Promise<string> {
  await expect(page).toHaveURL(/\/capstone\/chat\/[0-9a-f-]{36}$/);
  const id = new URL(page.url()).pathname.split('/').at(-1);
  if (id === undefined) {throw new Error(`no conversation id in ${page.url()}`);}
  return id;
}

/** Leaves the open conversation, then opens the one titled `title` from the history panel's Recent Conversations list. */
export async function reopen(page: Page, title: string): Promise<void> {
  await page.getByRole('button', { name: 'New Chat', exact: true }).click();
  await page.getByRole('navigation', { name: 'Past conversations' }).getByRole('link', { name: title, exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: title, exact: true })).toBeVisible();
}

/**
 * A table's pager, a named group whose count says how many rows the table holds ("1-20 of 61 records", and
 * "(filtered from N)" while a filter hides rows).
 */
export const pagerOf = (turn: Locator, table: string): Locator => turn.getByRole('group', { name: `${table} pages`, exact: true });

/** A pager's count ending in exactly `total` rows ("of 61 records", "of 1 record"). */
export const ofTotal = (total: number): string => `of ${total} ${total === 1 ? 'record' : 'records'}`;

/** How many rows a table holds (after any filter), read off its pager. */
export async function tableTotal(turn: Locator, table: string): Promise<number> {
  const text = (await pagerOf(turn, table).textContent()) ?? '';
  const total = /of (\d+)/.exec(text)?.[1];
  if (total === undefined) {throw new Error(`the ${table} pager shows no total: ${text}`);}
  return Number(total);
}

/** The value a card's one measure shows; a card is an article named by its title. */
export const cardValueOf = (turn: Locator, card: string): Locator => turn.getByRole('article', { name: card, exact: true }).locator('dd');

export interface Expense {
  readonly spentOn: string;
  readonly description: string;
  readonly amount: string;
}

/** Today in the owner's time zone, as a date field takes it: an expense may be dated today, never later. */
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

/** A new expense dated today, with a description no other test or run uses. */
export const newExpense = (): Expense => ({ spentOn: today(), description: `e2e ${randomUUID().slice(0, 8)}`, amount: `${randomInt(1, 500)}.25` });

/** Fills an add-expense Form: each field by its label, the first category offered. */
export async function fillExpense(page: Page, form: Locator, expense: Expense): Promise<void> {
  await form.getByRole('textbox', { name: 'Spent on' }).fill(expense.spentOn);
  await form.getByRole('textbox', { name: 'Description' }).fill(expense.description);
  await form.getByRole('button', { name: 'Category' }).click();
  await page.getByRole('option').first().click();
  const amount = form.getByRole('textbox', { name: 'Amount' });
  await amount.fill(expense.amount);
  // A number field takes its value when it loses focus
  await amount.press('Tab');
}
