import { DesignSystemRoot } from 'design-system';
import {
  A2UI_VERSION,
  componentDataPath,
  DEFAULT_PROMPT_MAX_LENGTH,
  fieldMessageKeys,
  ROOT_COMPONENT_ID,
  type A2uiServerMessage,
  type ConversationSummary,
  type MessageDescriptor,
  type Messages,
  type TurnView,
} from 'runtime-agnostic-chat-contracts';
import { tracePayload } from 'runtime-agnostic-shared-telemetry-contracts';
import { axe } from 'tools-test-isolated';
import { userEvent } from 'tools-test-isolated/browser';
import { render } from 'tools-test-isolated/react';
import { traceparentOf, traceRelay } from 'web-shared-telemetry';
import { chatPageMessages } from '../../src/ChatPage.tsx';
import { cardMessageKeys } from '../../src/features/a2ui/CardView.tsx';
import { dataTableMessageKeys } from '../../src/features/a2ui/DataTableView.tsx';
import { formatAsOf, formatCell } from '../../src/features/a2ui/format-value.ts';
import { formMessageKeys } from '../../src/features/a2ui/FormView.tsx';
import { formatMessage, type MessageValues } from '../../src/features/a2ui/messages.ts';
import { surfaceMessageKeys } from '../../src/features/a2ui/Surface.tsx';
import { rowHistoryMessageKeys } from '../../src/features/history/RowHistory.tsx';
import { failureMessage } from '../../src/features/turns/failure-message.ts';
import { ChatPage } from '../../src/index.ts';
// Outside tests/functional: in browser mode every file there is run as a test (tools-test-isolated functional config)
import {
  actionFetch,
  answerEvent,
  answerOf,
  apiFetch,
  cardValuesOf,
  conversationSummary,
  dataMessage,
  errorEvent,
  fieldOf,
  fieldsOf,
  formOf,
  formStateMessage,
  generated,
  historyOf,
  json,
  LATER,
  labelOf,
  NOW,
  rowOf,
  rowsMessages,
  savedTurn,
  scriptedFetch,
  valuesMessage,
  type Answer,
  type AnswerOptions,
  type ApiRequest,
  type Cell,
  type Generated,
} from '../support/answer-fixture.ts';
import { enter, entryOf, texts, type Entry, type Screen } from '../support/form-input.ts';

// The page in real Chromium over generated answers: any tables, cards and Forms chat's catalog describes, with names,
// labels and values no domain owns (#222). Expected text comes from the page's own messages (#239)

const SEED = 1;
const BASE = '/capstone/chat';
const KEYS = {
  form: formMessageKeys.Components.Chat.A2ui.Form,
  table: dataTableMessageKeys.Components.Chat.A2ui.DataTable,
  card: cardMessageKeys.Components.Chat.A2ui.Card,
  surface: surfaceMessageKeys.Components.Chat.A2ui.Surface,
  history: rowHistoryMessageKeys.Components.Chat.History,
};

const say = (descriptor: MessageDescriptor, values?: MessageValues): string => formatMessage(chatPageMessages, descriptor, values);

// The page moves the URL inside its base path; each test starts and ends on the runner's own URL
const runnerUrl = window.location.href;
afterEach(() => window.history.replaceState(null, '', runnerUrl));

function page(send?: typeof fetch, path = BASE, messages?: Messages) {
  return render(
    <DesignSystemRoot>
      <ChatPage basePath={BASE} path={path} apiUrl="/api/chat" {...(send !== undefined && { fetch: send })} {...(messages !== undefined && { messages })} />
    </DesignSystemRoot>,
  );
}

async function ask(screen: Screen, prompt: string) {
  await userEvent.fill(screen.getByRole('textbox', { name: 'Your question' }).element(), prompt);
  await screen.getByRole('button', { name: 'Ask' }).click();
}

/** A prompt or a typed value as a person writes one: words, so it cannot turn up inside an id or a hash by chance. */
const wordsOf = (source: Generated): string => `${source.fresh()} ${source.fresh()}`;

const grid = (screen: Screen, answer: Answer) => screen.getByRole('grid', { name: answer.table.component.title, exact: true });
const formOn = (screen: Screen, answer: Answer) => screen.getByRole('form', { name: answer.form?.title ?? '', exact: true });
const submitButton = (screen: Screen) => screen.getByRole('button', { name: say({ id: KEYS.form.Submit }), exact: true });
const cancelButton = (screen: Screen) => screen.getByRole('button', { name: say({ id: KEYS.form.Cancel }), exact: true });

async function fill(screen: Screen, entries: readonly Entry[]) {
  for (const { field, input } of entries) await enter(screen, say(field.label), field, input);
}

/** The card shows each measure's label, and its value formatted by the measure's type and unit, in order. */
async function expectCard(screen: Screen, answer: Answer, values: Readonly<Record<string, Cell>>) {
  const card = screen.getByRole('article', { name: answer.card.component.title, exact: true });
  const { measures } = answer.card.component;
  await expect.poll(() => texts(card.getByRole('definition'))).toEqual(measures.map((measure) => formatCell(measure, values[measure.key], answer.currency)));
  expect(texts(card.getByRole('term'))).toEqual(measures.map((measure) => say(measure.label)));
}

/** An answer with a Form of one field of each type and one with a value set, and what a person enters in it. */
function answerWithForm(source: Generated) {
  const form = formOf(source, fieldsOf(source));
  const answer = answerOf(source, { rows: 1, form });
  const entries = form.fields.map((field) => entryOf(source, field));
  const context = Object.fromEntries(entries.map(({ field, sent }) => [field.key, sent]));
  return { form, answer, entries, context };
}

describe(`ChatPage (seed ${SEED})`, () => {
  test('the page renders in the design system with no accessibility violations', async () => {
    const screen = await page();
    await expect.element(screen.getByRole('heading', { name: 'Chat' })).toBeVisible();
    expect(await axe(screen.container)).toHaveNoViolations();
  });

  test('refuses an empty or too long question before sending it', async () => {
    const { send, bodies } = scriptedFetch([]);
    const screen = await page(send);
    await ask(screen, '   ');
    await expect.element(screen.getByText('Type a question')).toBeVisible();
    await ask(screen, 'a'.repeat(DEFAULT_PROMPT_MAX_LENGTH + 1));
    await expect.element(screen.getByText(`Questions can be at most ${DEFAULT_PROMPT_MAX_LENGTH} characters`)).toBeVisible();
    expect(bodies).toEqual([]);
  });

  test("shows progress while a turn runs, blocks a second submit, then renders the answer's table and card", async () => {
    const source = generated(SEED);
    const answer = answerOf(source, { rows: 3 });
    const prompt = wordsOf(source);
    let open = () => {};
    const gate = new Promise<void>((resolve) => (open = resolve));
    const { send, bodies } = scriptedFetch([answerEvent(prompt, answer)], gate);
    const screen = await page(send);
    await ask(screen, prompt);
    await expect.element(screen.getByText('Querying your data')).toBeVisible();
    await expect.element(screen.getByRole('button', { name: 'Ask' })).toBeDisabled();
    open();
    await expect.element(grid(screen, answer)).toBeVisible();
    await expect.element(screen.getByRole('heading', { name: answer.card.component.title, exact: true })).toBeVisible();
    expect(bodies).toEqual([{ prompt }]);
    expect(await axe(screen.container)).toHaveNoViolations();
  });

  test('a follow-up joins the conversation the first answer started', async () => {
    const source = generated(SEED);
    const [firstPrompt, secondPrompt] = [wordsOf(source), wordsOf(source)];
    const first = answerEvent(firstPrompt, answerOf(source, { rows: 1 }));
    const { send, bodies } = scriptedFetch([first, answerEvent(secondPrompt, answerOf(source, { rows: 1 }))]);
    const screen = await page(send);
    await ask(screen, firstPrompt);
    await expect.element(screen.getByRole('grid')).toBeVisible();
    await ask(screen, secondPrompt);
    await vi.waitFor(() => expect(bodies).toEqual([{ prompt: firstPrompt }, { prompt: secondPrompt, conversationId: first.conversation.id }]));
  });

  test('a failed turn shows a plain message, and Resend sends the same prompt as a new turn', async () => {
    const source = generated(SEED);
    const answer = answerOf(source, { rows: 1 });
    const prompt = wordsOf(source);
    const { send, bodies } = scriptedFetch([errorEvent(prompt, 'timed_out'), answerEvent(prompt, answer)]);
    const screen = await page(send);
    await ask(screen, prompt);
    // The whole alert text, as a screen reader announces it: the hidden "Error: " first
    await expect.element(screen.getByRole('alert')).toHaveTextContent(`Error: ${failureMessage('timed_out')}`);
    await screen.getByRole('button', { name: 'Resend' }).click();
    await expect.element(grid(screen, answer)).toBeVisible();
    expect(bodies).toHaveLength(2);
    expect(bodies[1]).toEqual({ prompt, conversationId: errorEvent(prompt, 'timed_out').conversation.id });
  });

  // Well-formed messages only, so the catalog's checks are what refuse them
  const BROKEN: readonly { readonly what: string; readonly broken: (answer: Answer, source: Generated) => A2uiServerMessage[] }[] = [
    {
      what: 'a component the catalog does not have',
      broken: (answer, source) => [
        ...answer.messages,
        { version: A2UI_VERSION, updateComponents: { surfaceId: answer.surfaceId, components: [{ id: ROOT_COMPONENT_ID, component: source.fresh(), [source.fresh()]: source.fresh() }] } },
      ],
    },
    {
      what: 'another catalog',
      broken: (answer, source) =>
        answer.messages.map((message): A2uiServerMessage => ('createSurface' in message ? { ...message, createSurface: { ...message.createSurface, catalogId: `urn:${source.fresh()}` } } : message)),
    },
  ];

  test.each(BROKEN)('an answer naming $what shows an error in its place, not the components', async ({ broken }) => {
    const source = generated(SEED);
    const answer = answerOf(source, { rows: 1 });
    const prompt = wordsOf(source);
    const { send } = scriptedFetch([answerEvent(prompt, { ...answer, messages: broken(answer, source) })]);
    const screen = await page(send);
    await ask(screen, prompt);
    await expect.element(screen.getByRole('alert')).toHaveTextContent(`Error: ${say({ id: KEYS.surface.Unshowable })}`);
    await expect.element(screen.getByRole('grid')).not.toBeInTheDocument();
  });

  test('the table sorts, filters and pages its rows in the browser, with an empty state', async () => {
    const source = generated(SEED);
    const answer = answerOf(source, { rows: 25 });
    const { component, name, amount, rows } = answer.table;
    const [last, seventh] = [rows[rows.length - 1], rows[6]];
    if (last === undefined || seventh === undefined) throw new Error('expected 25 rows');
    const prompt = wordsOf(source);
    const { send } = scriptedFetch([answerEvent(prompt, answer)]);
    const screen = await page(send);
    await ask(screen, prompt);
    await expect.element(screen.getByText('1-20 of 25')).toBeVisible();
    await screen.getByRole('button', { name: 'Next page' }).click();
    await expect.element(screen.getByText('21-25 of 25')).toBeVisible();

    const header = screen.getByRole('columnheader', { name: say(amount.label), exact: true });
    await header.click();
    await header.click();
    await expect.element(header).toHaveAttribute('aria-sort', 'descending');
    // The amounts are 1.00 to 25.00, so the last row leads the first page once sorted down
    await expect.element(screen.getByRole('rowheader', { name: String(last[name.key]), exact: true })).toBeVisible();

    const filter = screen.getByRole('textbox', { name: `Filter ${component.title}`, exact: true });
    await userEvent.fill(filter.element(), String(seventh[name.key]));
    await expect.element(screen.getByText('1-1 of 1')).toBeVisible();
    // No generated name or amount holds a tilde
    await userEvent.fill(filter.element(), `${source.fresh()}~`);
    await expect.element(screen.getByText(say({ id: KEYS.table.Empty }), { exact: true })).toBeVisible();
    expect(await axe(screen.container)).toHaveNoViolations();
  });

  test("the card shows each measure's label and its value, formatted by its type and unit, and when the data was read", async () => {
    const source = generated(SEED);
    const answer = answerOf(source, { rows: 1 });
    const prompt = wordsOf(source);
    const { send } = scriptedFetch([answerEvent(prompt, answer)]);
    const screen = await page(send);
    await ask(screen, prompt);
    await expectCard(screen, answer, answer.card.values);
    const card = screen.getByRole('article', { name: answer.card.component.title, exact: true });
    await expect.element(card.getByText(say({ id: KEYS.card.AsOf }, { asOf: formatAsOf(NOW) }), { exact: true })).toBeVisible();
    expect(await axe(screen.container)).toHaveNoViolations();
  });

  test("a Form sends its action with what was entered, and the reply updates the answer in place: the table, the card, and the Form, read-only", async () => {
    const source = generated(SEED);
    const { form, answer, entries, context } = answerWithForm(source);
    const prompt = wordsOf(source);
    const added = rowOf(source, answer.table, `${source.random.int(100, 999)}.50`);
    const values = cardValuesOf(source, answer.card.component, false);
    const reply = [formStateMessage(answer, form, { status: 'submitted', values: context }), ...rowsMessages(answer, [...answer.table.rows, added]), valuesMessage(answer, values)];
    const { send, actions } = actionFetch(answerEvent(prompt, answer), [{ status: 200, body: { messages: reply } }]);
    const screen = await page(send);
    await ask(screen, prompt);
    await expect.element(formOn(screen, answer)).toBeVisible();
    expect(await axe(screen.container)).toHaveNoViolations();

    await fill(screen, entries);
    await submitButton(screen).click();
    await expect.element(screen.getByRole('rowheader', { name: String(added[answer.table.name.key]), exact: true })).toBeVisible();
    await expectCard(screen, answer, values);
    await expect.element(screen.getByText(say({ id: KEYS.form.Submitted }), { exact: true })).toBeVisible();
    await expect.element(formOn(screen, answer)).not.toBeInTheDocument();
    expect(actions).toEqual([
      { action: expect.objectContaining({ name: form.action.event.name, kind: 'submit', surfaceId: answer.surfaceId, sourceComponentId: form.id, context }) },
    ]);
    expect(await axe(screen.container)).toHaveNoViolations();
  });

  test('cancelling a Form sends its cancel, and the reply shows it cancelled', async () => {
    const source = generated(SEED);
    const { form, answer } = answerWithForm(source);
    const prompt = wordsOf(source);
    const { send, actions } = actionFetch(answerEvent(prompt, answer), [{ status: 200, body: { messages: [formStateMessage(answer, form, { status: 'cancelled' })] } }]);
    const screen = await page(send);
    await ask(screen, prompt);
    await cancelButton(screen).click();
    await expect.element(screen.getByText(say({ id: KEYS.form.Cancelled }), { exact: true })).toBeVisible();
    expect(actions).toEqual([{ action: expect.objectContaining({ name: form.action.event.name, kind: 'cancel', sourceComponentId: form.id, context: {} }) }]);
    expect(await axe(screen.container)).toHaveNoViolations();
  });

  test("the service's refusals show on their fields, and a failure keeps what was typed", async () => {
    const source = generated(SEED);
    const typedField = fieldOf(source, { type: 'text', values: null });
    const fields = [typedField, ...fieldsOf(source)];
    const form = formOf(source, fields);
    const answer = answerOf(source, { rows: 1, form });
    const entries = fields.map((field) => entryOf(source, field));
    const [, other] = fields;
    if (other === undefined) throw new Error('expected a second field');
    // One refusal by a shared key, one by a key only its default names
    const fieldErrors = { [typedField.key]: { id: fieldMessageKeys.Contracts.Data.Fields.Required }, [other.key]: labelOf(source) };
    const prompt = wordsOf(source);
    const { send } = actionFetch(answerEvent(prompt, answer), [
      { status: 400, body: { error: 'invalid_input', fieldErrors } },
      { status: 500, body: { error: 'internal' } },
    ]);
    const screen = await page(send);
    await ask(screen, prompt);
    await fill(screen, entries);
    await submitButton(screen).click();
    for (const refusal of Object.values(fieldErrors)) await expect.element(screen.getByText(say(refusal), { exact: true })).toBeVisible();

    await submitButton(screen).click();
    await expect.element(screen.getByRole('alert')).toHaveTextContent(`Error: ${say({ id: KEYS.form.Failed })}`);
    await expect.element(screen.getByRole('textbox', { name: say(typedField.label), exact: true })).toHaveValue(entries[0]?.input ?? '');
    expect(await axe(screen.container)).toHaveNoViolations();
  });

  test('a Form completed elsewhere (409) says so and takes nothing more', async () => {
    const source = generated(SEED);
    const { answer, entries } = answerWithForm(source);
    const prompt = wordsOf(source);
    const { send, actions } = actionFetch(answerEvent(prompt, answer), [{ status: 409, body: { error: 'conflict' } }]);
    const screen = await page(send);
    await ask(screen, prompt);
    await fill(screen, entries);
    await submitButton(screen).click();
    // The whole alert text, as a screen reader announces it: the hidden "Warning: " first
    await expect.element(screen.getByRole('status')).toHaveTextContent(`Warning: ${say({ id: KEYS.form.Conflict })}`);
    await expect.element(submitButton(screen)).toBeDisabled();
    expect(actions).toHaveLength(1);
    expect(await axe(screen.container)).toHaveNoViolations();
  });

  test("a Form whose bound state fails its schema shows an error in its own place, and the answer's other components still show", async () => {
    const source = generated(SEED);
    const { form, answer } = answerWithForm(source);
    const prompt = wordsOf(source);
    const messages = [...answer.messages, dataMessage(answer.surfaceId, componentDataPath(form.id, 'state'), { status: source.fresh() })];
    const { send } = scriptedFetch([answerEvent(prompt, { ...answer, messages })]);
    const screen = await page(send);
    await ask(screen, prompt);
    await expect.element(screen.getByRole('alert')).toHaveTextContent(`Error: ${say({ id: KEYS.surface.ComponentUnshowable })}`);
    await expect.element(grid(screen, answer)).toBeVisible();
    await expect.element(screen.getByRole('heading', { name: answer.card.component.title, exact: true })).toBeVisible();
    await expect.element(formOn(screen, answer)).not.toBeInTheDocument();
  });

  test("an app's messages replace the views' text: a button's by its key, and a column's label by its key", async () => {
    const source = generated(SEED);
    const { answer } = answerWithForm(source);
    const prompt = wordsOf(source);
    const [submitText, columnText] = [source.fresh(), source.fresh()];
    const { send } = scriptedFetch([answerEvent(prompt, answer)]);
    const screen = await page(send, BASE, { [KEYS.form.Submit]: submitText, [answer.table.name.label.id]: columnText });
    await ask(screen, prompt);
    await expect.element(screen.getByRole('button', { name: submitText, exact: true })).toBeVisible();
    await expect.element(screen.getByRole('columnheader', { name: columnText, exact: true })).toBeVisible();
    await expect.element(submitButton(screen)).not.toBeInTheDocument();
  });

  interface Saved {
    readonly summary: ConversationSummary;
    readonly prompt: string;
    readonly answer: Answer;
  }

  /**
   * The service for two saved conversations: the list, each conversation's turn, and the replies a test sets by
   * method and path. The first conversation's table names `historySource`, when given.
   */
  function savedConversations(source: Generated, options: { stale?: boolean; historySource?: string } = {}) {
    const first: Saved = { summary: conversationSummary(1, source.fresh()), prompt: wordsOf(source), answer: answerOf(source, { rows: 2, historySource: options.historySource ?? null }) };
    const second: Saved = { summary: conversationSummary(2, source.fresh()), prompt: wordsOf(source), answer: answerOf(source, { rows: 1 }) };
    const turns = new Map<string, TurnView>([
      [first.summary.id, savedTurn(first.answer, first.prompt, options.stale ?? false)],
      [second.summary.id, savedTurn(second.answer, second.prompt)],
    ]);
    const conversations = new Map<string, ConversationSummary>([first, second].map(({ summary }) => [summary.id, summary]));
    const replies = new Map<string, () => Response>();
    const { send, requests } = apiFetch((request: ApiRequest) => {
      const reply = replies.get(`${request.method} ${request.path}`);
      if (reply !== undefined) return reply();
      if (request.method !== 'GET') return undefined;
      if (request.path === '/api/chat/conversations') return json(200, { conversations: [first.summary, second.summary] });
      const id = request.path.slice('/api/chat/conversations/'.length);
      const conversation = conversations.get(id);
      const turn = turns.get(id);
      return conversation === undefined || turn === undefined ? undefined : json(200, { conversation, turns: [turn] });
    });
    return { send, requests, replies, first, second };
  }

  test('the sidebar lists the conversations, and a path with a conversation id opens it', async () => {
    const { send, first, second } = savedConversations(generated(SEED));
    window.history.replaceState(null, '', `${BASE}/${first.summary.id}`);
    const screen = await page(send, `${BASE}/${first.summary.id}`);
    await expect.element(screen.getByRole('navigation', { name: 'Conversations' })).toBeVisible();
    await expect.element(screen.getByRole('link', { name: first.summary.title, exact: true })).toHaveAttribute('aria-current', 'page');
    await expect.element(screen.getByRole('link', { name: second.summary.title, exact: true })).not.toHaveAttribute('aria-current');
    await expect.element(screen.getByRole('heading', { name: first.summary.title, exact: true })).toBeVisible();
    await expect.element(screen.getByText(first.prompt, { exact: true })).toBeVisible();
    await expect.element(grid(screen, first.answer)).toBeVisible();
    expect(await axe(screen.container)).toHaveNoViolations();
  });

  test('a conversation link moves the URL and opens it, and Back returns to the one before', async () => {
    const { send, requests, first, second } = savedConversations(generated(SEED));
    window.history.replaceState(null, '', `${BASE}/${first.summary.id}`);
    const screen = await page(send, `${BASE}/${first.summary.id}`);
    await expect.element(screen.getByText(first.prompt, { exact: true })).toBeVisible();

    await screen.getByRole('link', { name: second.summary.title, exact: true }).click();
    await expect.element(screen.getByText(second.prompt, { exact: true })).toBeVisible();
    expect(window.location.pathname).toBe(`${BASE}/${second.summary.id}`);
    expect(requests).toContainEqual({ method: 'GET', path: `/api/chat/conversations/${second.summary.id}` });

    window.history.back();
    await expect.element(screen.getByText(first.prompt, { exact: true })).toBeVisible();
    await expect.element(screen.getByText(second.prompt, { exact: true })).not.toBeInTheDocument();
  });

  test('a turn that ends after the user opened another conversation leaves that conversation on screen, and the next question joins it', async () => {
    const source = generated(SEED);
    const { send: saved, second } = savedConversations(source);
    const [prompt, next] = [wordsOf(source), wordsOf(source)];
    const answer = answerOf(source, { rows: 1 });
    let open = () => {};
    const gate = new Promise<void>((resolve) => (open = resolve));
    const turns = scriptedFetch([answerEvent(prompt, answer)], gate);
    const send: typeof fetch = (input, init) => (init?.method === 'POST' && String(input).endsWith('/turns') ? turns.send(input, init) : saved(input, init));
    const screen = await page(send);
    await ask(screen, prompt);
    await expect.element(screen.getByText('Querying your data')).toBeVisible();
    await screen.getByRole('link', { name: second.summary.title, exact: true }).click();
    await expect.element(screen.getByText(second.prompt, { exact: true })).toBeVisible();

    open();
    await expect.element(screen.getByRole('button', { name: 'Ask' })).toBeEnabled();
    expect(window.location.pathname).toBe(`${BASE}/${second.summary.id}`);
    await expect.element(screen.getByText(second.prompt, { exact: true })).toBeVisible();
    await expect.element(grid(screen, answer)).not.toBeInTheDocument();

    await ask(screen, next);
    await vi.waitFor(() => expect(turns.bodies).toEqual([{ prompt }, { prompt: next, conversationId: second.summary.id }]));
    await expect.element(grid(screen, answer)).toBeVisible();
  });

  test('New chat while a conversation is loading stays empty when that load returns', async () => {
    const source = generated(SEED);
    const { send: saved, first } = savedConversations(source);
    const prompt = wordsOf(source);
    const answer = answerOf(source, { rows: 1 });
    let open = () => {};
    const gate = new Promise<void>((resolve) => (open = resolve));
    const turns = scriptedFetch([answerEvent(prompt, answer)]);
    const send: typeof fetch = async (input, init) => {
      if (init?.method === 'POST' && String(input).endsWith('/turns')) return turns.send(input, init);
      // The first conversation's turns arrive only once the test lets them
      if (String(input) === `/api/chat/conversations/${first.summary.id}`) await gate;
      return saved(input, init);
    };
    window.history.replaceState(null, '', `${BASE}/${first.summary.id}`);
    const screen = await page(send, `${BASE}/${first.summary.id}`);
    await expect.element(screen.getByText('Loading the conversation')).toBeVisible();
    await screen.getByRole('button', { name: 'New chat' }).click();
    open();

    // Whichever comes first, the late load or this question, the new chat holds only its own turn
    await ask(screen, prompt);
    await expect.element(grid(screen, answer)).toBeVisible();
    await expect.element(screen.getByText(first.prompt, { exact: true })).not.toBeInTheDocument();
    expect(turns.bodies).toEqual([{ prompt }]);
  });

  test('a saved turn with nothing left to show, such as a Form never acted on, shows its prompt alone', async () => {
    const { send, replies, first } = savedConversations(generated(SEED));
    const turn = savedTurn({ surfaceId: first.answer.surfaceId, messages: [] }, first.prompt);
    replies.set(`GET /api/chat/conversations/${first.summary.id}`, () => json(200, { conversation: first.summary, turns: [turn] }));
    window.history.replaceState(null, '', `${BASE}/${first.summary.id}`);
    const screen = await page(send, `${BASE}/${first.summary.id}`);
    await expect.element(screen.getByText(first.prompt, { exact: true })).toBeVisible();
    expect(screen.getByRole('alert').elements()).toHaveLength(0);
  });

  test('an unknown conversation shows a plain not-found message in its place', async () => {
    const { send } = savedConversations(generated(SEED));
    const missing = conversationSummary(9, 'missing').id;
    const screen = await page(send, `${BASE}/${missing}`);
    await expect.element(screen.getByRole('alert')).toHaveTextContent(`Error: ${failureMessage('not_found')}`);
    await expect.element(screen.getByRole('navigation', { name: 'Conversations' })).toBeVisible();
  });

  test('delete asks first, and only a confirmed delete sends it and opens a new chat', async () => {
    let deleted = false;
    const { send, requests, replies, first, second } = savedConversations(generated(SEED));
    replies.set('GET /api/chat/conversations', () => json(200, { conversations: deleted ? [second.summary] : [first.summary, second.summary] }));
    replies.set(`DELETE /api/chat/conversations/${first.summary.id}`, () => {
      deleted = true;
      return json(204);
    });
    window.history.replaceState(null, '', `${BASE}/${first.summary.id}`);
    const screen = await page(send, `${BASE}/${first.summary.id}`);
    await screen.getByRole('button', { name: 'Delete conversation' }).click();
    await expect.element(screen.getByRole('alertdialog', { name: 'Delete this conversation?' })).toBeVisible();
    expect(requests.filter((request) => request.method === 'DELETE')).toEqual([]);
    expect(await axe(document.body)).toHaveNoViolations();

    await screen.getByRole('button', { name: 'Delete', exact: true }).click();
    await expect.element(screen.getByRole('link', { name: first.summary.title, exact: true })).not.toBeInTheDocument();
    expect(requests.filter((request) => request.method === 'DELETE')).toEqual([{ method: 'DELETE', path: `/api/chat/conversations/${first.summary.id}` }]);
    expect(window.location.pathname).toBe(BASE);
    await expect.element(screen.getByText(first.prompt, { exact: true })).not.toBeInTheDocument();
  });

  test('a stale answer says so in words and Refresh replaces its data, clearing the mark', async () => {
    const source = generated(SEED);
    const { send, requests, replies, first } = savedConversations(source, { stale: true });
    const refreshPath = `/api/chat/turns/${first.answer.surfaceId}/refresh`;
    const refreshed = { ...savedTurn(answerOf(source, { rows: 3, surfaceId: first.answer.surfaceId }), first.prompt), asOf: LATER };
    replies.set(`POST ${refreshPath}`, () => json(200, { turn: refreshed }));
    const screen = await page(send, `${BASE}/${first.summary.id}`);
    await expect.element(screen.getByText(/^This data may have changed since/)).toBeVisible();
    await expect.element(screen.getByText('1-2 of 2')).toBeVisible();
    expect(await axe(screen.container)).toHaveNoViolations();

    await screen.getByRole('button', { name: 'Refresh' }).click();
    await expect.element(screen.getByText('1-3 of 3')).toBeVisible();
    await expect.element(screen.getByText(/^This data may have changed since/)).not.toBeInTheDocument();
    expect(requests).toContainEqual({ method: 'POST', path: refreshPath });
  });

  test('a failed Refresh keeps the saved answer and says the data could not be refreshed', async () => {
    const { send, replies, first } = savedConversations(generated(SEED), { stale: true });
    replies.set(`POST /api/chat/turns/${first.answer.surfaceId}/refresh`, () => json(500, { error: 'internal' }));
    const screen = await page(send, `${BASE}/${first.summary.id}`);
    await screen.getByRole('button', { name: 'Refresh' }).click();
    await expect.element(screen.getByRole('alert')).toHaveTextContent("Error: The data couldn't be refreshed. Try again.");
    await expect.element(screen.getByText('1-2 of 2')).toBeVisible();
  });

  test("selecting a row of a table with a history source shows that row's edit history, read from that source's route", async () => {
    const source = generated(SEED);
    const historySource = source.fresh();
    const { send, requests, replies, first } = savedConversations(source, { historySource });
    const { table, currency } = first.answer;
    const [row] = table.rows;
    if (row === undefined) throw new Error('expected a row');
    const { by, after, history } = historyOf(source, table, row);
    // The generic route of contracts/http-api.md: the source and the row's handle, each one path segment
    const route = `/api/chat/datasets/${encodeURIComponent(historySource)}/rows/${encodeURIComponent(String(row['ref']))}/history`;
    replies.set(`GET ${route}`, () => json(200, history));
    const screen = await page(send, `${BASE}/${first.summary.id}`);
    const details = screen.getByRole('group', { name: `${table.component.title}: selected row`, exact: true });
    await expect.element(details).toHaveTextContent('Select a row to see its details.');

    await screen.getByRole('rowheader', { name: String(row[table.name.key]), exact: true }).click();
    await expect.element(details.getByRole('list', { name: say({ id: KEYS.history.Label }), exact: true })).toBeVisible();
    await expect.element(details.getByText(say({ id: KEYS.history.Created }, { at: formatAsOf(NOW), by }), { exact: true })).toBeVisible();
    await expect.element(details.getByText(say({ id: KEYS.history.Updated }, { at: formatAsOf(LATER), by }), { exact: true })).toBeVisible();
    for (const column of table.component.columns) {
      const line = say({ id: KEYS.history.Added }, { column: say(column.label), after: formatCell(column, row[column.key], currency) });
      await expect.element(details.getByText(line, { exact: true })).toBeVisible();
    }
    const changed = say({ id: KEYS.history.Changed }, { column: say(table.amount.label), before: formatCell(table.amount, row[table.amount.key], currency), after: formatCell(table.amount, after, currency) });
    await expect.element(details.getByText(changed, { exact: true })).toBeVisible();
    expect(requests).toContainEqual({ method: 'GET', path: route });
    expect(await axe(screen.container)).toHaveNoViolations();
  });

  const NO_HISTORY: readonly { readonly what: string; readonly options: (source: Generated) => AnswerOptions }[] = [
    { what: 'names no history source', options: () => ({ rows: 2, historySource: null }) },
    { what: 'has rows without a handle, as a summary does', options: (source) => ({ rows: 2, historySource: source.fresh(), refs: false }) },
  ];

  test.each(NO_HISTORY)('a table that $what offers no row details', async ({ options }) => {
    const source = generated(SEED);
    const answer = answerOf(source, options(source));
    const prompt = wordsOf(source);
    const { send } = scriptedFetch([answerEvent(prompt, answer)]);
    const screen = await page(send);
    await ask(screen, prompt);
    await expect.element(grid(screen, answer)).toBeVisible();
    await expect.element(screen.getByRole('group', { name: `${answer.table.component.title}: selected row`, exact: true })).not.toBeInTheDocument();
  });

  // Spec 014 T010: the session cookie goes with every chat API call, and a 401 reaches the host, which signs out
  test('a 401 from the conversation list tells the host once that the session ended, and the page says the list failed', async () => {
    const onUnauthorized = vi.fn();
    const { send } = apiFetch((request) => (request.method === 'GET' && request.path === '/api/chat/conversations' ? json(401, { error: 'unauthorized' }) : undefined));
    const screen = await render(
      <DesignSystemRoot>
        <ChatPage basePath={BASE} path={BASE} apiUrl="/api/chat" fetch={send} onUnauthorized={onUnauthorized} />
      </DesignSystemRoot>,
    );
    await expect.element(screen.getByRole('alert')).toHaveTextContent("Error: Your conversations couldn't be loaded.");
    expect(onUnauthorized).toHaveBeenCalledOnce();
  });

  test("every request the page sends carries credentials 'same-origin': list, open, row history, Refresh, turn, action and delete", async () => {
    const source = generated(SEED);
    const historySource = source.fresh();
    const saved = savedConversations(source, { stale: true, historySource });
    const { first } = saved;
    const id = first.summary.id;
    const [row] = first.answer.table.rows;
    if (row === undefined) throw new Error('expected a row');
    const historyRoute = `/api/chat/datasets/${encodeURIComponent(historySource)}/rows/${encodeURIComponent(String(row['ref']))}/history`;
    saved.replies.set(`GET ${historyRoute}`, () => json(200, historyOf(source, first.answer.table, row).history));
    const refreshPath = `/api/chat/turns/${first.answer.surfaceId}/refresh`;
    saved.replies.set(`POST ${refreshPath}`, () => json(200, { turn: { ...savedTurn(answerOf(source, { rows: 3, surfaceId: first.answer.surfaceId }), first.prompt), asOf: LATER } }));
    saved.replies.set(`DELETE /api/chat/conversations/${id}`, () => json(204));
    const { form, answer } = answerWithForm(source);
    const prompt = wordsOf(source);
    const asked = actionFetch(answerEvent(prompt, answer), [{ status: 200, body: { messages: [formStateMessage(answer, form, { status: 'cancelled' })] } }]);
    const isTurnOrAction = (input: RequestInfo | URL) => String(input).endsWith('/turns') || String(input).endsWith('/actions');
    const { wrapped, requests } = recording((input, init) => (init?.method === 'POST' && isTurnOrAction(input) ? asked.send(input, init) : saved.send(input, init)));
    window.history.replaceState(null, '', `${BASE}/${id}`);
    const screen = await page(wrapped, `${BASE}/${id}`);

    await screen.getByRole('rowheader', { name: String(row[first.answer.table.name.key]), exact: true }).click();
    await expect.element(screen.getByRole('list', { name: say({ id: KEYS.history.Label }), exact: true })).toBeVisible();
    await screen.getByRole('button', { name: 'Refresh' }).click();
    await expect.element(screen.getByText('1-3 of 3')).toBeVisible();
    await ask(screen, prompt);
    await cancelButton(screen).click();
    await expect.element(screen.getByText(say({ id: KEYS.form.Cancelled }), { exact: true })).toBeVisible();
    await screen.getByRole('button', { name: 'Delete conversation' }).click();
    await screen.getByRole('button', { name: 'Delete', exact: true }).click();
    await vi.waitFor(() => expect(window.location.pathname).toBe(BASE));

    expect(requests.map(({ path, init }) => `${init?.method ?? 'GET'} ${path}`)).toEqual(
      expect.arrayContaining([
        'GET /api/chat/conversations',
        `GET /api/chat/conversations/${id}`,
        `GET ${historyRoute}`,
        `POST ${refreshPath}`,
        'POST /api/chat/turns',
        'POST /api/chat/actions',
        `DELETE /api/chat/conversations/${id}`,
      ]),
    );
    expect(requests.map(({ init }) => init?.credentials)).toEqual(requests.map(() => 'same-origin'));
  });
});

// SC-008, browser hop: the page's spans reach a relay of their own, whose POSTs the stubbed global fetch records (the
// page's API calls go through the injected fetch instead). Other tests' pages share the /api/chat/traces relay, which
// can post during a traced test, so `spans` reads only this page's own relay
async function tracedPage(send: typeof fetch, relayReply: () => Promise<Response> = async () => new Response(null, { status: 202 })) {
  const url = `/test-traces/${crypto.randomUUID()}`;
  const posts: { url: string; body: string; headers: Headers }[] = [];
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    posts.push({ url: String(input), body: String(init?.body), headers: new Headers(init?.headers) });
    return relayReply();
  });
  const relay = traceRelay(url);
  const screen = await render(
    <DesignSystemRoot>
      <ChatPage basePath={BASE} path={BASE} apiUrl="/api/chat" fetch={send} telemetry={relay} />
    </DesignSystemRoot>,
  );
  const spans = async () => {
    await relay.flush();
    return posts.filter((post) => post.url === url).flatMap((post) => tracePayload.parse(JSON.parse(post.body)).spans);
  };
  return { screen, posts, spans };
}

/** The injected fetch, recording each request it passes on. */
function recording(send: typeof fetch) {
  const requests: { path: string; init: RequestInit | undefined }[] = [];
  const wrapped: typeof fetch = (input, init) => {
    requests.push({ path: String(input), init });
    return send(input, init);
  };
  return { wrapped, requests };
}

// The browser's own hash of the text, not the page's helper
const sha256 = async (text: string) =>
  Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))), (byte) => byte.toString(16).padStart(2, '0')).join('');

describe(`trace correlation (SC-008, browser hop, seed ${SEED})`, () => {
  afterEach(() => vi.unstubAllGlobals());

  test("a turn sends its span's traceparent and body hash, and the span reaches the relay without the prompt", async () => {
    const source = generated(SEED);
    const prompt = wordsOf(source);
    const answer = answerOf(source, { rows: 1 });
    const { wrapped, requests } = recording(scriptedFetch([answerEvent(prompt, answer)]).send);
    const { screen, posts, spans } = await tracedPage(wrapped);
    await ask(screen, prompt);
    await expect.element(grid(screen, answer)).toBeVisible();

    const submit = (await spans()).find((span) => span.name === 'chat.turn.submit');
    if (submit === undefined) throw new Error('no chat.turn.submit span was relayed');
    const turn = requests.find((request) => request.path.endsWith('/turns'));
    const headers = new Headers(turn?.init?.headers);
    expect(headers.get('traceparent')).toBe(traceparentOf(submit));
    expect(headers.get('x-amz-content-sha256')).toBe(await sha256(String(turn?.init?.body)));
    expect(submit.attributes).toMatchObject({ 'chat.turn.outcome': 'answered', 'http.response.status_code': 200 });
    expect(posts.every((post) => !post.body.includes(prompt))).toBe(true);
  });

  test("an action sends its span's traceparent and body hash, and its span names the action and its kind, not the values", async () => {
    const source = generated(SEED);
    const secretField = fieldOf(source, { type: 'text', values: null });
    const form = formOf(source, [secretField, ...fieldsOf(source)]);
    const answer = answerOf(source, { rows: 1, form });
    const secret = wordsOf(source);
    const entries: Entry[] = form.fields.map((field) => (field.key === secretField.key ? { field, input: secret, sent: secret } : entryOf(source, field)));
    const context = Object.fromEntries(entries.map(({ field, sent }) => [field.key, sent]));
    const prompt = wordsOf(source);
    const { send } = actionFetch(answerEvent(prompt, answer), [{ status: 200, body: { messages: [formStateMessage(answer, form, { status: 'submitted', values: context })] } }]);
    const { wrapped, requests } = recording(send);
    const { screen, posts, spans } = await tracedPage(wrapped);
    await ask(screen, prompt);
    await expect.element(formOn(screen, answer)).toBeVisible();
    await fill(screen, entries);
    await submitButton(screen).click();
    await expect.element(screen.getByText(say({ id: KEYS.form.Submitted }), { exact: true })).toBeVisible();

    const submit = (await spans()).find((span) => span.name === 'chat.action.submit');
    if (submit === undefined) throw new Error('no chat.action.submit span was relayed');
    const action = requests.find((request) => request.path.endsWith('/actions'));
    const headers = new Headers(action?.init?.headers);
    expect(headers.get('traceparent')).toBe(traceparentOf(submit));
    expect(headers.get('x-amz-content-sha256')).toBe(await sha256(String(action?.init?.body)));
    expect(submit.attributes).toMatchObject({ 'chat.action.name': form.action.event.name, 'chat.action.kind': 'submit', 'chat.action.outcome': 'ok', 'http.response.status_code': 200 });
    // A query for turn outcomes never counts a Form action
    expect(submit.attributes).not.toHaveProperty(['chat.turn.outcome']);
    expect(posts.every((post) => !post.body.includes(secret))).toBe(true);
  });

  test("a cancel's span names its kind", async () => {
    const source = generated(SEED);
    const { form, answer } = answerWithForm(source);
    const prompt = wordsOf(source);
    const { send } = actionFetch(answerEvent(prompt, answer), [{ status: 200, body: { messages: [formStateMessage(answer, form, { status: 'cancelled' })] } }]);
    const { screen, spans } = await tracedPage(send);
    await ask(screen, prompt);
    await cancelButton(screen).click();
    await expect.element(screen.getByText(say({ id: KEYS.form.Cancelled }), { exact: true })).toBeVisible();

    const cancel = (await spans()).find((span) => span.name === 'chat.action.submit');
    expect(cancel?.attributes).toMatchObject({ 'chat.action.name': form.action.event.name, 'chat.action.kind': 'cancel', 'chat.action.outcome': 'ok' });
  });

  test('a failed relay post shows the user nothing', async () => {
    const source = generated(SEED);
    const prompt = wordsOf(source);
    const answer = answerOf(source, { rows: 1 });
    const { screen, spans } = await tracedPage(scriptedFetch([answerEvent(prompt, answer)]).send, async () => {
      throw new TypeError('Failed to fetch');
    });
    await ask(screen, prompt);
    await expect.element(grid(screen, answer)).toBeVisible();
    await spans();
    await expect.element(screen.getByRole('alert')).not.toBeInTheDocument();
  });
});
