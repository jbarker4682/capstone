import { checkA11y, expect, test, type Locator } from 'tools-test-e2e';
import { ask, conversationId, openChat } from '../tests/e2e/chat-page.ts';
import { at } from '../tests/e2e/scripted-plan.ts';

// Spec 012 T034, US6 scenario 3, by hand with a local Ollama (`pnpm nx run chat-e2e:e2e-real`): a real model's
// answers render as valid catalog components, and their figures come from the database. The model reads only each
// result's shape and the rows go straight to the page (ADR 0074); the count question is checked against the total the
// first answer's own result read from the database

// The chat service gives a turn MODEL_TIMEOUT_MS (120 s) per model call; a cold model also loads first
const ANSWER_TIMEOUT_MS = 300_000;

/** The value an answered turn's surface writes at a data path ending in `suffix`, as the conversation API returns it. */
function written(turn: unknown, suffix: string): unknown {
  const messages = at(turn, 'messages');
  const update = Array.isArray(messages)
    ? messages.find((message: unknown) => {
        const path = at(message, 'updateDataModel', 'path');
        return typeof path === 'string' && path.endsWith(suffix);
      })
    : undefined;
  return at(update, 'updateDataModel', 'value');
}

async function expectValid(turn: Locator): Promise<void> {
  await expect(turn.getByRole('alert')).toHaveCount(0);
  await expect(turn).not.toContainText("can't be shown");
}

test('a real model answers with valid views whose figures come from the database', async ({ page }) => {
  await openChat(page);
  const listed = await ask(page, 'Show my expenses as a table', { timeout: ANSWER_TIMEOUT_MS });
  await expect(listed.getByRole('grid')).toBeVisible();
  await expectValid(listed);

  const opened = await page.request.get(`/api/chat/conversations/${await conversationId(page)}`);
  expect(opened.status()).toBe(200);
  const total = written(at(await opened.json(), 'turns', 0), '/totalRows');
  expect(typeof total === 'number' && total > 0).toBe(true);

  const counted = await ask(page, 'How many expenses do I have?', { timeout: ANSWER_TIMEOUT_MS });
  await expectValid(counted);
  await expect(counted).toContainText(String(total));
  expect(await checkA11y(page)).toHaveNoViolations();
});
