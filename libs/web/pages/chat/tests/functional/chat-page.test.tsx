import { DesignSystemRoot, vars } from 'design-system';
import {
  A2UI_VERSION,
  componentDataPath,
  DEFAULT_PROMPT_MAX_LENGTH,
  fieldMessageKeys,
  ROOT_COMPONENT_ID,
  type A2uiServerMessage,
  type ConversationSummary,
  type MessageDescriptor,
  type TurnView,
} from 'runtime-agnostic-chat-contracts';
import { tracePayload } from 'runtime-agnostic-shared-telemetry-contracts';
import { axe } from 'tools-test-isolated';
import { page as browser, userEvent } from 'tools-test-isolated/browser';
import { render } from 'tools-test-isolated/react';
import { traceparentOf, traceRelay } from 'web-shared-telemetry';
import { COLUMN_REM, GUTTER_REM, HISTORY_PANEL_REM, RAIL_TIER_FROM_REM, SHORT_WINDOW_REM, TOP_TIER_FROM_REM } from '../../src/chat-layout.ts';
import { CHAT_CLASS } from '../../src/chat-page-css.ts';
import { CHAT_PAGE_MESSAGES as chatPageMessages } from '../../src/container/constants.ts';
import { surfaceMessageKeys } from '../../src/features/a2ui/components/Surface.tsx';
import { cardMessageKeys } from '../../src/features/a2ui/components/views/CardView.tsx';
import { dataTableMessageKeys } from '../../src/features/a2ui/components/views/DataTableView.tsx';
import { formMessageKeys } from '../../src/features/a2ui/components/views/FormView.tsx';
import { formatAsOf, formatCell } from '../../src/features/a2ui/format-value.ts';
import { formatMessage, type MessageValues } from '../../src/features/a2ui/messages.ts';
import { PAGE_SIZE } from '../../src/features/a2ui/view-rows.ts';
import { conversationSummary as headerSummary } from '../../src/features/conversations/components/ConversationHeader.tsx';
import { conversationMessageKeys } from '../../src/features/conversations/conversation-messages.ts';
import { rowHistoryMessageKeys } from '../../src/features/history/RowHistory.tsx';
import { questionBoxMessageKeys } from '../../src/features/turns/components/QuestionBox.tsx';
import { failureMessage } from '../../src/features/turns/failure-message.ts';
import { greeting } from '../../src/features/welcome/greeting.ts';
import { ChatPage, type ChatPageProps } from '../../src/index.ts';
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
  ME,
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
  conversations: conversationMessageKeys.Components.Chat.Conversations,
  questionBox: questionBoxMessageKeys.Components.Chat.QuestionBox,
};

const say = (descriptor: MessageDescriptor, values?: MessageValues): string => formatMessage(chatPageMessages, descriptor, values);

// The page moves the URL inside its base path; each test starts and ends on the runner's own URL
const runnerUrl = window.location.href;
afterEach(() => window.history.replaceState(null, '', runnerUrl));

function page(send?: typeof fetch, path = BASE, props: Pick<ChatPageProps, 'messages' | 'suggestions'> = {}) {
  return render(
    <DesignSystemRoot>
      <ChatPage basePath={BASE} path={path} apiUrl="/api/chat" {...(send !== undefined && { fetch: send })} {...props} />
    </DesignSystemRoot>,
  );
}

/**
 * The page as the chat app mounts it in the host: the host's area is a full-height flex column, and the app's root
 * fills it (the micro-frontend contract), so the history panel and the answers each scroll on their own.
 */
function hostedPage(send: typeof fetch, path = BASE) {
  return render(
    <div style={{ height: '100dvh', display: 'flex', flexDirection: 'column' }}>
      <DesignSystemRoot fill>
        <ChatPage basePath={BASE} path={path} apiUrl="/api/chat" fetch={send} />
      </DesignSystemRoot>
    </div>,
  );
}

interface WindowSize {
  readonly width: number;
  readonly height: number;
}

/** Runs `body` on a window of `size`, then gives the runner back its own window size, so the other tests keep theirs. */
async function onWindow(size: WindowSize, body: () => Promise<void>) {
  const { innerWidth, innerHeight } = window;
  await browser.viewport(size.width, size.height);
  try {
    await body();
  } finally {
    await browser.viewport(innerWidth, innerHeight);
  }
}

/**
 * Runs `body` on a desktop-sized window, above the design system's full-height size (40rem by 30rem) and wide enough
 * for the history panel beside the chat, then gives the runner back its own window size, so the other tests keep the
 * small-window layout, where the panel shows only as a drawer.
 */
const onFullHeightWindow = (body: () => Promise<void>, width = 1280) => onWindow({ width, height: 800 }, body);

/** A length in rem as the browser lays it out, in pixels. */
const pixels = (rem: number) => rem * Number.parseFloat(getComputedStyle(document.documentElement).fontSize);

/**
 * A window for each tier, by the page row's widths in `chat-layout.ts`: midway between the rail's and the panel's
 * thresholds for the rail; 320px wide for the tier without either, the narrowest WCAG 1.4.10 asks to reflow at; and a
 * wide window a pixel lower than the full-height layout's least height. The top tier is `onFullHeightWindow`'s.
 */
const TIER_WINDOW = {
  rail: { width: Math.round(pixels((RAIL_TIER_FROM_REM + TOP_TIER_FROM_REM) / 2)), height: 800 },
  none: { width: 320, height: 640 },
  short: { width: 1280, height: Math.floor(pixels(SHORT_WINDOW_REM)) - 1 },
};

/** A window wide enough that the chat pane beside the open panel is wider than the column at its widest plus the side space. */
const WIDE_WINDOW = Math.ceil(pixels(HISTORY_PANEL_REM.initial + COLUMN_REM.max + 4 * GUTTER_REM.desktop));

/** The welcome's heading, the page's h1 with no conversation open: the greeting for now, with the first name if given. */
const welcomeHeading = (screen: Screen, firstName?: string) => screen.getByRole('heading', { level: 1, name: greeting(new Date().getHours(), firstName), exact: true });

const askButton = (screen: Screen) => screen.getByRole('button', { name: say({ id: KEYS.questionBox.Ask }), exact: true });

async function ask(screen: Screen, prompt: string) {
  await userEvent.fill(questionBox(screen).element(), prompt);
  await askButton(screen).click();
}

/** A prompt or a typed value as a person writes one: words, so it cannot turn up inside an id or a hash by chance. */
const wordsOf = (source: Generated): string => `${source.fresh()} ${source.fresh()}`;

const grid = (screen: Screen, answer: Answer) => screen.getByRole('grid', { name: answer.table.component.title, exact: true });
const formOn = (screen: Screen, answer: Answer) => screen.getByRole('form', { name: answer.form?.title ?? '', exact: true });
const submitButton = (screen: Screen) => screen.getByRole('button', { name: say({ id: KEYS.form.Submit }), exact: true });
const cancelButton = (screen: Screen) => screen.getByRole('button', { name: say({ id: KEYS.form.Cancel }), exact: true });
/** A table's count under it, in its pager group: "1-20 of 25 records". */
const pagerOf = (screen: Screen, answer: Answer) => screen.getByRole('group', { name: `${answer.table.component.title} pages`, exact: true });
/** An answer's A2UI components, in their raised block. */
const answerBlocks = (screen: Screen) => screen.getByRole('group', { name: 'Answer', exact: true });
/** The open conversation's turns; the list spans the chat column. */
const turnList = (screen: Screen) => screen.getByRole('list', { name: 'Conversation', exact: true });
/** The answers' scrolling region, which a keyboard can focus. */
const conversationRegion = (screen: Screen) => screen.getByRole('region', { name: 'Conversation', exact: true });
const questionBox = (screen: Screen) => screen.getByRole('textbox', { name: say({ id: KEYS.questionBox.Question }), exact: true });
/** The page's own button that opens the history drawer, in the tier without the panel or its rail. */
const historyButton = (screen: Screen) => screen.getByRole('button', { name: say({ id: KEYS.conversations.OpenHistory }), exact: true });
const historyDrawer = (screen: Screen) => screen.getByRole('dialog', { name: 'Chat history', exact: true });
/** The chat pane that holds an element: the area beside the history panel. */
function paneOf(element: Element): DOMRect {
  const pane = element.closest(`.${CHAT_CLASS.pane}`);
  if (pane === null) {throw new Error('not in the chat pane');}
  return pane.getBoundingClientRect();
}

/** A text response's block starts at the chat column's start and takes at most 85% of its width. */
function expectTextResponse(screen: Screen, block: Element | null) {
  if (block === null) {throw new Error('no text response block');}
  const column = turnList(screen).element().getBoundingClientRect();
  const { left, width } = block.getBoundingClientRect();
  expect(left).toBeCloseTo(column.left, 0);
  // Within a pixel: layout rounds a percentage to its own units
  expect(width).toBeLessThanOrEqual(column.width * 0.85 + 1);
}

/** A token's colour as the browser resolves it inside the design system's root, which defines the tokens. */
function colourOf(token: string, inside: Element): string {
  const probe = document.createElement('div');
  probe.style.backgroundColor = token;
  inside.append(probe);
  const colour = getComputedStyle(probe).backgroundColor;
  probe.remove();
  return colour;
}

/** A font-size token as the browser resolves it inside the design system's root. */
function fontSizeOf(token: string, inside: Element): string {
  const probe = document.createElement('div');
  probe.style.fontSize = token;
  inside.append(probe);
  const size = getComputedStyle(probe).fontSize;
  probe.remove();
  return size;
}

/** A turn's time: a `<time>` in the last line of its entry. */
function turnTimeOf(entry: Element | undefined): HTMLTimeElement {
  const time = entry?.lastElementChild?.querySelector('time');
  if (!(time instanceof HTMLTimeElement)) {throw new Error('the turn shows no time');}
  return time;
}

async function fill(screen: Screen, entries: readonly Entry[]) {
  for (const { field, input } of entries) {await enter(screen, say(field.label), field, input);}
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
    await expect.element(welcomeHeading(screen)).toBeVisible();
    expect(screen.getByRole('heading', { level: 1 }).elements()).toHaveLength(1);
    expect(await axe(screen.container)).toHaveNoViolations();
  });

  test('the welcome greets the person by the first name /me gives, with no accessibility violations', async () => {
    const screen = await page(scriptedFetch([]).send);
    await expect.element(welcomeHeading(screen, ME.firstName)).toBeVisible();
    expect(screen.getByRole('heading', { level: 1 }).elements()).toHaveLength(1);
    expect(await axe(screen.container)).toHaveNoViolations();
  });

  test('the welcome greets without a name when /me fails, and shows no error for it', async () => {
    await onFullHeightWindow(async () => {
      const { send, requests } = apiFetch((request) => (request.path === '/api/chat/me' ? json(500, { error: 'internal' }) : json(200, { conversations: [] })));
      const screen = await page(send);
      await vi.waitFor(() => expect(requests).toContainEqual({ method: 'GET', path: '/api/chat/me' }));
      await expect.element(screen.getByText('No conversations yet.', { exact: true })).toBeVisible();
      await expect.element(welcomeHeading(screen)).toBeVisible();
      expect(screen.getByRole('alert').elements()).toHaveLength(0);
    });
  });

  test("a suggested question on the welcome sends that question, the answer takes the welcome's place, and focus moves to the answers", async () => {
    const source = generated(SEED);
    const suggestions = [wordsOf(source), wordsOf(source), wordsOf(source)];
    const chosen = source.random.pick(suggestions);
    const answer = answerOf(source, { rows: 1 });
    const { send, bodies } = scriptedFetch([answerEvent(chosen, answer)]);
    const screen = await page(send, BASE, { suggestions });
    const offered = screen.getByRole('list', { name: 'Suggested questions', exact: true });
    await expect.element(offered).toBeVisible();
    expect(texts(offered.getByRole('button'))).toEqual(suggestions);
    const box = questionBox(screen).element();

    await offered.getByRole('button', { name: chosen, exact: true }).click();
    await expect.element(grid(screen, answer)).toBeVisible();
    expect(bodies).toEqual([{ prompt: chosen }]);
    await expect.element(offered).not.toBeInTheDocument();
    await expect.element(welcomeHeading(screen, ME.firstName)).not.toBeInTheDocument();
    // The pressed suggestion left with the welcome, so focus moved to the answers rather than to the page
    await expect.element(conversationRegion(screen)).toHaveFocus();
    // The question box moved from under the greeting to under the answers as the same element
    expect(questionBox(screen).element()).toBe(box);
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
    await expect.element(askButton(screen)).toBeDisabled();
    open();
    await expect.element(grid(screen, answer)).toBeVisible();
    await expect.element(screen.getByRole('heading', { name: answer.card.component.title, exact: true })).toBeVisible();
    expect(bodies).toEqual([{ prompt }]);
    // An answer that fits its block takes no tab stop of its own
    await expect.element(answerBlocks(screen)).not.toHaveAttribute('tabindex');
    expect(await axe(screen.container)).toHaveNoViolations();
  });

  test('Enter sends the question and Shift+Enter adds a line first; Enter while a turn runs sends nothing', async () => {
    const source = generated(SEED);
    const [first, second] = [wordsOf(source), wordsOf(source)];
    const prompt = `${first}\n${second}`;
    const answer = answerOf(source, { rows: 1 });
    let open = () => {};
    const gate = new Promise<void>((resolve) => (open = resolve));
    const { send, bodies } = scriptedFetch([answerEvent(prompt, answer)], gate);
    const screen = await page(send);
    await userEvent.type(questionBox(screen), `${first}{Shift>}{Enter}{/Shift}${second}`);
    await expect.element(questionBox(screen)).toHaveValue(prompt);
    expect(bodies).toEqual([]);

    await userEvent.keyboard('{Enter}');
    await expect.element(screen.getByText('Querying your data')).toBeVisible();
    await userEvent.keyboard('{Enter}');
    open();
    await expect.element(grid(screen, answer)).toBeVisible();
    expect(bodies).toEqual([{ prompt }]);
  });

  test("a question is a raised block at the column's end, its line breaks kept; its answer is a raised block the column's full width", async () => {
    const source = generated(SEED);
    const prompt = `${wordsOf(source)}\n${wordsOf(source)}`;
    const answer = answerOf(source, { rows: 1 });
    const { send } = scriptedFetch([answerEvent(prompt, answer)]);
    const screen = await page(send);
    await ask(screen, prompt);
    await expect.element(grid(screen, answer)).toBeVisible();

    const column = turnList(screen).element().getBoundingClientRect();
    const [turn] = turnList(screen).getByRole('listitem').elements();
    const question = turn?.firstElementChild;
    if (!(question instanceof HTMLElement)) {throw new Error('the turn shows no question');}
    // innerText follows the rendering, so a collapsed line break would read as a space
    expect(question.innerText).toBe(prompt);
    const asked = question.getBoundingClientRect();
    expect(asked.right).toBeCloseTo(column.right, 0);
    expect(asked.left).toBeGreaterThan(column.left);
    expect(asked.width).toBeLessThanOrEqual(column.width * 0.7 + 1);

    const block = answerBlocks(screen).element();
    const answered = block.getBoundingClientRect();
    expect(answered.left).toBeCloseTo(column.left, 0);
    expect(answered.right).toBeCloseTo(column.right, 0);
    const raised = colourOf(vars['theme.surface-raised'], turnList(screen).element());
    expect(getComputedStyle(question).backgroundColor).toBe(raised);
    expect(getComputedStyle(block).backgroundColor).toBe(raised);
    expect(await axe(screen.container)).toHaveNoViolations();
  });

  test('an answer whose card holds a value too long to wrap scrolls inside its own block, which a keyboard can reach, and the page never widens', async () => {
    const source = generated(SEED);
    const answer = answerOf(source, { rows: 1 });
    // One unbroken value for every measure: a value no measure's type formats shows as sent
    const long = source.random.word(300, 300);
    const values = Object.fromEntries(answer.card.component.measures.map((measure) => [measure.key, long]));
    const prompt = wordsOf(source);
    const { send } = scriptedFetch([answerEvent(prompt, { ...answer, messages: [...answer.messages, valuesMessage(answer, values)] })]);
    const screen = await page(send);
    await ask(screen, prompt);
    const card = screen.getByRole('article', { name: answer.card.component.title, exact: true });
    await expect.poll(() => texts(card.getByRole('definition'))).toEqual(answer.card.component.measures.map(() => long));

    const block = answerBlocks(screen);
    await vi.waitFor(() => expect(block.element().scrollWidth).toBeGreaterThan(block.element().clientWidth));
    expect(document.documentElement.scrollWidth).toBe(document.documentElement.clientWidth);
    await expect.element(block).toHaveAttribute('tabindex', '0');
    // axe's scrollable-region-focusable among them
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

  test('a failed turn shows a plain message and when it was recorded, and Resend sends the same prompt as a new turn', async () => {
    const source = generated(SEED);
    const answer = answerOf(source, { rows: 1 });
    const prompt = wordsOf(source);
    const failed = errorEvent(prompt, 'timed_out');
    const { send, bodies } = scriptedFetch([failed, answerEvent(prompt, answer)]);
    const screen = await page(send);
    await ask(screen, prompt);
    // The whole alert text, as a screen reader announces it: the hidden "Error: " first
    await expect.element(screen.getByRole('alert')).toHaveTextContent(`Error: ${failureMessage('timed_out')}`);
    // A text response: at the column's start, at most 85% of its width (the live region is inside the Alert's box)
    expectTextResponse(screen, screen.getByRole('alert').element().parentElement);
    // The service recorded the failed turn, so it shows when, as an answered one does
    const time = turnTimeOf(turnList(screen).getByRole('listitem').elements()[0]);
    expect(time.dateTime).toBe(failed.turn.createdAt);
    expect(time.textContent).toBe(formatAsOf(failed.turn.createdAt));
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
    const { name, amount, rows } = answer.table;
    const [last, seventh] = [rows[rows.length - 1], rows[6]];
    if (last === undefined || seventh === undefined) {throw new Error('expected 25 rows');}
    const prompt = wordsOf(source);
    const { send } = scriptedFetch([answerEvent(prompt, answer)]);
    const screen = await page(send);
    await ask(screen, prompt);
    await expect.element(pagerOf(screen, answer).getByText(`1-${PAGE_SIZE} of ${rows.length} records`, { exact: true })).toBeVisible();
    await screen.getByRole('button', { name: 'Next page' }).click();
    await expect.element(pagerOf(screen, answer).getByText(`${PAGE_SIZE + 1}-${rows.length} of ${rows.length} records`, { exact: true })).toBeVisible();

    const header = screen.getByRole('columnheader', { name: say(amount.label), exact: true });
    await header.click();
    await header.click();
    await expect.element(header).toHaveAttribute('aria-sort', 'descending');
    // The amounts are 1.00 to 25.00, so the last row leads the first page once sorted down
    await expect.element(screen.getByRole('rowheader', { name: String(last[name.key]), exact: true })).toBeVisible();

    const filter = screen.getByRole('textbox', { name: 'Filter rows', exact: true });
    await userEvent.fill(filter.element(), String(seventh[name.key]));
    // One page left, so no page buttons; the count says how many rows the filter hides
    await expect.element(pagerOf(screen, answer)).toHaveTextContent(`1-1 of 1 record (filtered from ${rows.length})`);
    await expect.element(screen.getByRole('button', { name: 'Next page' })).not.toBeInTheDocument();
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
    if (other === undefined) {throw new Error('expected a second field');}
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
    for (const refusal of Object.values(fieldErrors)) {await expect.element(screen.getByText(say(refusal), { exact: true })).toBeVisible();}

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
    const screen = await page(send, BASE, { messages: { [KEYS.form.Submit]: submitText, [answer.table.name.label.id]: columnText } });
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
      if (reply !== undefined) {return reply();}
      if (request.method !== 'GET') {return undefined;}
      if (request.path === '/api/chat/conversations') {return json(200, { conversations: [first.summary, second.summary] });}
      const id = request.path.slice('/api/chat/conversations/'.length);
      const conversation = conversations.get(id);
      const turn = turns.get(id);
      return conversation === undefined || turn === undefined ? undefined : json(200, { conversation, turns: [turn] });
    });
    return { send, requests, replies, first, second };
  }

  test('the sidebar lists the conversations, each with when it was started, and a path with a conversation id opens it', async () => {
    await onFullHeightWindow(async () => {
      const { send, first, second } = savedConversations(generated(SEED));
      window.history.replaceState(null, '', `${BASE}/${first.summary.id}`);
      const screen = await page(send, `${BASE}/${first.summary.id}`);
      await expect.element(screen.getByRole('navigation', { name: 'Past conversations' })).toBeVisible();
      await expect.element(screen.getByRole('link', { name: first.summary.title, exact: true })).toHaveAttribute('aria-current', 'page');
      await expect.element(screen.getByRole('link', { name: second.summary.title, exact: true })).not.toHaveAttribute('aria-current');
      // Each link stays named by its title alone, and reads when its conversation started as its description
      for (const { summary } of [first, second]) {
        const link = screen.getByRole('link', { name: summary.title, exact: true });
        await expect.element(link).toHaveAccessibleDescription(formatAsOf(summary.createdAt));
        const time = document.getElementById(link.element().getAttribute('aria-describedby') ?? '')?.querySelector('time');
        expect(time?.dateTime).toBe(summary.createdAt);
      }
      await expect.element(screen.getByRole('heading', { level: 1, name: first.summary.title, exact: true })).toBeVisible();
      await expect.element(screen.getByText(first.prompt, { exact: true })).toBeVisible();
      await expect.element(grid(screen, first.answer)).toBeVisible();
      expect(await axe(screen.container)).toHaveNoViolations();
    });
  });

  test('the history panel hides behind a toggle, leaving a rail with New Chat, and shows again', async () => {
    await onFullHeightWindow(async () => {
      const { send, first } = savedConversations(generated(SEED));
      const screen = await page(send);
      const history = screen.getByRole('complementary', { name: 'Chat history' });
      await expect.element(history.getByRole('link', { name: first.summary.title, exact: true })).toBeVisible();
      // Open: the bar holds the toggle, then New Chat, with no heading; the Recent Conversations heading, a size up from
      // the list's text, heads the list under it
      const toggle = history.getByRole('button', { name: 'Hide chat history' }).element();
      const newChat = history.getByRole('button', { name: 'New Chat', exact: true });
      await expect.element(newChat).toBeVisible();
      expect(toggle.nextElementSibling?.contains(newChat.element())).toBe(true);
      const recents = history.getByRole('heading', { level: 2, name: say({ id: KEYS.conversations.Recent }), exact: true });
      await expect.element(recents).toBeVisible();
      expect(getComputedStyle(recents.element()).fontSize).toBe(fontSizeOf(vars['font.size.lg'], history.element()));
      expect(toggle.parentElement?.contains(recents.element())).toBe(false);
      expect(history.getByRole('heading', { name: 'Conversations', exact: true }).elements()).toHaveLength(0);

      await history.getByRole('button', { name: 'Hide chat history' }).click();
      await expect.element(history.getByRole('button', { name: 'Show chat history' })).toHaveAttribute('aria-expanded', 'false');
      await expect.element(history.getByRole('link', { name: first.summary.title, exact: true })).not.toBeInTheDocument();
      await history.getByRole('button', { name: 'New Chat', exact: true }).click();
      expect(window.location.pathname).toBe(BASE);
      expect(await axe(screen.container)).toHaveNoViolations();

      await history.getByRole('button', { name: 'Show chat history' }).click();
      await expect.element(history.getByRole('link', { name: first.summary.title, exact: true })).toBeVisible();
    });
  });

  test("in the top tier the panel sits beside the chat pane at the page's edges, and the column is at its widest, centred, with at least the wide side space", async () => {
    await onFullHeightWindow(async () => {
      const screen = await hostedPage(scriptedFetch([]).send);
      // The resize edge shows only in the top tier, so it says the panel is beside the chat
      await expect.element(screen.getByRole('separator', { name: 'Resize Chat history', exact: true })).toBeVisible();
      const heading = welcomeHeading(screen, ME.firstName);
      await expect.element(heading).toBeVisible();
      expect(historyButton(screen).elements()).toHaveLength(0);

      // The panel and the chat pane reach the sides of the host's area: the page row pads neither side
      const row = screen.getByRole('complementary', { name: 'Chat history' }).element().closest('[data-ds] > div');
      if (!(row instanceof HTMLElement)) {throw new Error('no page row');}
      const { paddingInlineStart, paddingInlineEnd } = getComputedStyle(row);
      expect([paddingInlineStart, paddingInlineEnd].map((padding) => Number.parseFloat(padding))).toEqual([0, 0]);

      // The welcome's column, which holds its heading, is at its widest, with equal space each side, at least the
      // side space of the tiers with a panel
      const column = heading.element().parentElement;
      if (column === null) {throw new Error('no chat column');}
      const box = column.getBoundingClientRect();
      const pane = paneOf(column);
      expect(box.width).toBeCloseTo(pixels(COLUMN_REM.max), 0);
      const [before, after] = [box.left - pane.left, pane.right - box.right];
      expect(before).toBeGreaterThanOrEqual(pixels(GUTTER_REM.desktop));
      expect(Math.abs(after - before)).toBeLessThanOrEqual(1);
    }, WIDE_WINDOW);
  });

  test("on a full-height window the history panel's bar and an open conversation's header share one height, so their bottom borders form one line", async () => {
    await onFullHeightWindow(async () => {
      const { send, first } = savedConversations(generated(SEED));
      window.history.replaceState(null, '', `${BASE}/${first.summary.id}`);
      const screen = await hostedPage(send, `${BASE}/${first.summary.id}`);
      await expect.element(screen.getByRole('separator', { name: 'Resize Chat history', exact: true })).toBeVisible();
      const heading = screen.getByRole('heading', { level: 1, name: first.summary.title, exact: true });
      await expect.element(heading).toBeVisible();

      // The bar holds the panel's toggle; the header holds the page's h1
      const bar = screen.getByRole('button', { name: 'Hide chat history' }).element().parentElement;
      const header = heading.element().parentElement;
      if (bar === null || header === null) {throw new Error('no panel bar or conversation header');}
      expect(header.getBoundingClientRect().top).toBeCloseTo(bar.getBoundingClientRect().top, 0);
      expect(header.getBoundingClientRect().bottom).toBeCloseTo(bar.getBoundingClientRect().bottom, 0);
      // Each draws the line as its own bottom border
      expect(Number.parseFloat(getComputedStyle(bar).borderBottomWidth)).toBeGreaterThan(0);
      expect(getComputedStyle(header).borderBottomWidth).toBe(getComputedStyle(bar).borderBottomWidth);
    });
  });

  test('the question box shows no label but a placeholder in the words that name it, with Ask beside the text at the bottom end of the same frame, and a muted line under the box', async () => {
    const screen = await page(scriptedFetch([]).send);
    const question = say({ id: KEYS.questionBox.Question });
    await expect.element(questionBox(screen)).toBeVisible();
    await expect.element(questionBox(screen)).toHaveAttribute('placeholder', question);
    // Named by the words, which show nowhere as text
    expect(screen.getByText(question, { exact: true }).elements()).toHaveLength(0);

    const text = questionBox(screen).element();
    const form = text.closest('form');
    if (form === null) {throw new Error('the question box is not a form');}
    const button = askButton(screen).element();
    expect(form.contains(button)).toBe(true);
    const field = text.getBoundingClientRect();
    const ask = button.getBoundingClientRect();
    expect(ask.left).toBeGreaterThanOrEqual(field.right);
    expect(ask.bottom).toBeCloseTo(field.bottom, 0);
    // At the frame's end, inside its border and padding
    const frame = form.getBoundingClientRect();
    const inside = Number.parseFloat(getComputedStyle(form).borderRightWidth) + Number.parseFloat(getComputedStyle(form).paddingRight);
    expect(ask.right).toBeCloseTo(frame.right - inside, 0);
    await expect.element(screen.getByText(say({ id: KEYS.questionBox.Disclaimer }), { exact: true })).toBeVisible();
    expect(await axe(screen.container)).toHaveNoViolations();
  });

  test('a new question scrolls into view inside the answers, above the docked question box', async () => {
    await onFullHeightWindow(async () => {
      const source = generated(SEED);
      const [firstPrompt, secondPrompt] = [wordsOf(source), wordsOf(source)];
      // A first answer taller than the window, so the second question starts below the answers' visible part
      const first = answerOf(source, { rows: 25 });
      const { send } = scriptedFetch([answerEvent(firstPrompt, first), answerEvent(secondPrompt, answerOf(source, { rows: 1 }))]);
      const screen = await hostedPage(send);
      await expect.element(screen.getByRole('separator', { name: 'Resize Chat history', exact: true })).toBeVisible();
      await ask(screen, firstPrompt);
      await expect.element(grid(screen, first)).toBeVisible();

      await ask(screen, secondPrompt);
      const answers = screen.getByRole('region', { name: 'Conversation', exact: true });
      await expect.element(answers.getByText(secondPrompt, { exact: true })).toBeInViewport();
      await expect.element(questionBox(screen)).toBeInViewport();
    });
  });

  test('an open conversation heads the chat area with its title, how many questions it holds and when the last was answered; each turn shows when it was asked', async () => {
    const { send, first } = savedConversations(generated(SEED));
    window.history.replaceState(null, '', `${BASE}/${first.summary.id}`);
    const screen = await page(send, `${BASE}/${first.summary.id}`);
    const heading = screen.getByRole('heading', { level: 1, name: first.summary.title, exact: true });
    await expect.element(heading).toBeVisible();
    // The title is cut to one line, so its full text is also the heading's title
    await expect.element(heading).toHaveAttribute('title', first.summary.title);
    // The service's one saved turn of the conversation
    const saved = savedTurn(first.answer, first.prompt);
    await expect.element(screen.getByText(headerSummary(1, saved.createdAt), { exact: true })).toBeVisible();
    // Its time, muted, under the turn and outside its A2UI block, apart from the answer's own "Data as of"
    const [entry] = turnList(screen).getByRole('listitem').elements();
    const time = turnTimeOf(entry);
    expect(time.dateTime).toBe(saved.createdAt);
    expect(time.textContent).toBe(formatAsOf(saved.createdAt));
    expect(answerBlocks(screen).element().contains(time)).toBe(false);
    expect(getComputedStyle(time).color).toBe(colourOf(vars['theme.text-muted'], turnList(screen).element()));
    expect(await axe(screen.container)).toHaveNoViolations();
  });

  test('a conversation link moves the URL and opens it, and Back returns to the one before', async () => {
    await onFullHeightWindow(async () => {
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
  });

  test('a turn that ends after the user opened another conversation leaves that conversation on screen, and the next question joins it', async () => {
    await onFullHeightWindow(async () => {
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
      await expect.element(askButton(screen)).toBeEnabled();
      expect(window.location.pathname).toBe(`${BASE}/${second.summary.id}`);
      await expect.element(screen.getByText(second.prompt, { exact: true })).toBeVisible();
      await expect.element(grid(screen, answer)).not.toBeInTheDocument();

      await ask(screen, next);
      await vi.waitFor(() => expect(turns.bodies).toEqual([{ prompt }, { prompt: next, conversationId: second.summary.id }]));
      await expect.element(grid(screen, answer)).toBeVisible();
    });
  });

  test('New Chat while a conversation is loading stays empty when that load returns', async () => {
    await onFullHeightWindow(async () => {
      const source = generated(SEED);
      const { send: saved, first } = savedConversations(source);
      const prompt = wordsOf(source);
      const answer = answerOf(source, { rows: 1 });
      let open = () => {};
      const gate = new Promise<void>((resolve) => (open = resolve));
      const turns = scriptedFetch([answerEvent(prompt, answer)]);
      const send: typeof fetch = async (input, init) => {
        if (init?.method === 'POST' && String(input).endsWith('/turns')) {return turns.send(input, init);}
        // The first conversation's turns arrive only once the test lets them
        if (String(input) === `/api/chat/conversations/${first.summary.id}`) {await gate;}
        return saved(input, init);
      };
      window.history.replaceState(null, '', `${BASE}/${first.summary.id}`);
      const screen = await page(send, `${BASE}/${first.summary.id}`);
      await expect.element(screen.getByText('Loading the conversation')).toBeVisible();
      await screen.getByRole('button', { name: 'New Chat', exact: true }).click();
      open();

      // Whichever comes first, the late load or this question, the new chat holds only its own turn
      await ask(screen, prompt);
      await expect.element(grid(screen, answer)).toBeVisible();
      await expect.element(screen.getByText(first.prompt, { exact: true })).not.toBeInTheDocument();
      expect(turns.bodies).toEqual([{ prompt }]);
    });
  });

  test('a saved turn with nothing left to show, such as a Form never acted on, shows its prompt alone, with no answer block', async () => {
    const { send, replies, first } = savedConversations(generated(SEED));
    const turn = savedTurn({ surfaceId: first.answer.surfaceId, messages: [] }, first.prompt);
    replies.set(`GET /api/chat/conversations/${first.summary.id}`, () => json(200, { conversation: first.summary, turns: [turn] }));
    window.history.replaceState(null, '', `${BASE}/${first.summary.id}`);
    const screen = await page(send, `${BASE}/${first.summary.id}`);
    await expect.element(screen.getByText(first.prompt, { exact: true })).toBeVisible();
    expect(screen.getByRole('alert').elements()).toHaveLength(0);
    expect(answerBlocks(screen).elements()).toHaveLength(0);
  });

  test('an unknown conversation shows a plain not-found message in its place', async () => {
    await onFullHeightWindow(async () => {
      const { send } = savedConversations(generated(SEED));
      const missing = conversationSummary(9, 'missing').id;
      const screen = await page(send, `${BASE}/${missing}`);
      await expect.element(screen.getByRole('alert')).toHaveTextContent(`Error: ${failureMessage('not_found')}`);
      await expect.element(screen.getByRole('navigation', { name: 'Past conversations' })).toBeVisible();
    });
  });

  /** The saved conversations, with a delete route for `deleted` that drops it from the list once it answers. */
  function deletable(source: Generated) {
    const saved = savedConversations(source);
    const gone = new Set<string>();
    saved.replies.set('GET /api/chat/conversations', () =>
      json(200, { conversations: [saved.first.summary, saved.second.summary].filter((summary) => !gone.has(summary.id)) }),
    );
    for (const { summary } of [saved.first, saved.second]) {
      saved.replies.set(`DELETE /api/chat/conversations/${summary.id}`, () => {
        gone.add(summary.id);
        return json(204);
      });
    }
    return saved;
  }

  const trashOf = (screen: Screen, summary: ConversationSummary) => screen.getByRole('button', { name: `Delete conversation ${summary.title}`, exact: true });
  const deletes = (requests: readonly ApiRequest[]) => requests.filter((request) => request.method === 'DELETE');

  test("each conversation's trash button asks first, naming it; Keep it deletes nothing and returns focus to the button", async () => {
    await onFullHeightWindow(async () => {
      const { send, requests, first } = deletable(generated(SEED));
      window.history.replaceState(null, '', `${BASE}/${first.summary.id}`);
      const screen = await page(send, `${BASE}/${first.summary.id}`);
      await trashOf(screen, first.summary).click();
      const dialog = screen.getByRole('alertdialog', { name: 'Delete this conversation?' });
      await expect
        .element(dialog.getByText(`"${first.summary.title}" and its answers will be removed from your history. You can't get it back, but a record of it is kept for audit.`, { exact: true }))
        .toBeVisible();
      expect(await axe(document.body)).toHaveNoViolations();

      await dialog.getByRole('button', { name: 'Keep it' }).click();
      await expect.element(dialog).not.toBeInTheDocument();
      await expect.element(trashOf(screen, first.summary)).toHaveFocus();
      expect(deletes(requests)).toEqual([]);
    });
  });

  test('a confirmed delete of the open conversation sends it, opens a new chat and moves focus to New Chat', async () => {
    await onFullHeightWindow(async () => {
      const { send, requests, first } = deletable(generated(SEED));
      window.history.replaceState(null, '', `${BASE}/${first.summary.id}`);
      const screen = await page(send, `${BASE}/${first.summary.id}`);
      await trashOf(screen, first.summary).click();
      await screen.getByRole('button', { name: 'Delete', exact: true }).click();

      await expect.element(screen.getByRole('link', { name: first.summary.title, exact: true })).not.toBeInTheDocument();
      expect(deletes(requests)).toEqual([{ method: 'DELETE', path: `/api/chat/conversations/${first.summary.id}` }]);
      expect(window.location.pathname).toBe(BASE);
      await expect.element(screen.getByText(first.prompt, { exact: true })).not.toBeInTheDocument();
      await expect.element(screen.getByRole('button', { name: 'New Chat', exact: true })).toHaveFocus();
    });
  });

  test('deleting another conversation leaves the open one open', async () => {
    await onFullHeightWindow(async () => {
      const { send, requests, first, second } = deletable(generated(SEED));
      window.history.replaceState(null, '', `${BASE}/${first.summary.id}`);
      const screen = await page(send, `${BASE}/${first.summary.id}`);
      await expect.element(screen.getByText(first.prompt, { exact: true })).toBeVisible();
      await trashOf(screen, second.summary).click();
      await screen.getByRole('button', { name: 'Delete', exact: true }).click();

      await expect.element(screen.getByRole('link', { name: second.summary.title, exact: true })).not.toBeInTheDocument();
      expect(deletes(requests)).toEqual([{ method: 'DELETE', path: `/api/chat/conversations/${second.summary.id}` }]);
      expect(window.location.pathname).toBe(`${BASE}/${first.summary.id}`);
      await expect.element(screen.getByText(first.prompt, { exact: true })).toBeVisible();
      await expect.element(screen.getByRole('heading', { level: 1, name: first.summary.title, exact: true })).toBeVisible();
    });
  });

  test("the open conversation's trash button is disabled while its turn runs", async () => {
    await onFullHeightWindow(async () => {
      const source = generated(SEED);
      const { send: saved, first, second } = deletable(source);
      const prompt = wordsOf(source);
      let open = () => {};
      const gate = new Promise<void>((resolve) => (open = resolve));
      const turns = scriptedFetch([answerEvent(prompt, answerOf(source, { rows: 1 }))], gate);
      const send: typeof fetch = (input, init) => (init?.method === 'POST' && String(input).endsWith('/turns') ? turns.send(input, init) : saved(input, init));
      window.history.replaceState(null, '', `${BASE}/${first.summary.id}`);
      const screen = await page(send, `${BASE}/${first.summary.id}`);
      await expect.element(screen.getByText(first.prompt, { exact: true })).toBeVisible();
      await ask(screen, prompt);
      await expect.element(trashOf(screen, first.summary)).toBeDisabled();
      await expect.element(trashOf(screen, second.summary)).toBeEnabled();
      open();
      await expect.element(trashOf(screen, first.summary)).toBeEnabled();
    });
  });

  test('in the rail tier only the rail shows beside the chat; its button opens the history as a drawer, which Escape or picking a conversation closes, focus back on the button', async () => {
    await onWindow(TIER_WINDOW.rail, async () => {
      const { send, first, second } = savedConversations(generated(SEED));
      window.history.replaceState(null, '', `${BASE}/${first.summary.id}`);
      const screen = await hostedPage(send, `${BASE}/${first.summary.id}`);
      await expect.element(screen.getByRole('heading', { level: 1, name: first.summary.title, exact: true })).toBeVisible();
      const show = screen.getByRole('complementary', { name: 'Chat history' }).getByRole('button', { name: 'Show chat history', exact: true });
      await expect.element(show).toHaveAttribute('aria-haspopup', 'dialog');
      await expect.element(show).toHaveAttribute('aria-expanded', 'false');
      // No open panel, resize edge or page button: the rail stands in for them
      expect(screen.getByRole('navigation', { name: 'Past conversations' }).elements()).toHaveLength(0);
      expect(screen.getByRole('separator').elements()).toHaveLength(0);
      expect(historyButton(screen).elements()).toHaveLength(0);
      // The chat pane keeps its least width: the column's minimum and the wide side space either side
      expect(paneOf(turnList(screen).element()).width).toBeGreaterThanOrEqual(pixels(COLUMN_REM.min + 2 * GUTTER_REM.desktop) - 1);
      expect(await axe(screen.container)).toHaveNoViolations();

      await show.click();
      const drawer = historyDrawer(screen);
      await expect.element(drawer.getByRole('link', { name: second.summary.title, exact: true })).toBeVisible();
      expect(await axe(document.body)).toHaveNoViolations();
      await userEvent.keyboard('{Escape}');
      await expect.element(drawer).not.toBeInTheDocument();
      await expect.element(show).toHaveFocus();

      await show.click();
      await drawer.getByRole('link', { name: second.summary.title, exact: true }).click();
      await expect.element(drawer).not.toBeInTheDocument();
      await expect.element(screen.getByRole('heading', { level: 1, name: second.summary.title, exact: true })).toBeVisible();
      expect(window.location.pathname).toBe(`${BASE}/${second.summary.id}`);
      await expect.element(show).toHaveFocus();
    });
  });

  test('without room for the rail, the "Chat history" button at the start of the top row opens the history as a drawer; picking a conversation closes it, focus back on the same button', async () => {
    await onWindow(TIER_WINDOW.none, async () => {
      const { send, first } = savedConversations(generated(SEED));
      const screen = await hostedPage(send);
      // This service gives no first name, so the greeting has none
      await expect.element(welcomeHeading(screen)).toBeVisible();
      expect(screen.getByRole('complementary', { name: 'Chat history' }).elements()).toHaveLength(0);
      expect(screen.getByRole('separator').elements()).toHaveLength(0);
      // On the welcome too, in a top row of its own
      const open = historyButton(screen);
      await expect.element(open).toBeVisible();
      await expect.element(open).toHaveAttribute('aria-expanded', 'false');
      await expect.element(open).toHaveAttribute('aria-haspopup', 'dialog');
      expect(await axe(screen.container)).toHaveNoViolations();

      const button = open.element();
      await open.click();
      const drawer = historyDrawer(screen);
      await expect.element(drawer.getByRole('heading', { level: 2, name: say({ id: KEYS.conversations.Recent }), exact: true })).toBeVisible();
      expect(button.getAttribute('aria-expanded')).toBe('true');
      await drawer.getByRole('link', { name: first.summary.title, exact: true }).click();
      await expect.element(drawer).not.toBeInTheDocument();
      const heading = screen.getByRole('heading', { level: 1, name: first.summary.title, exact: true });
      await expect.element(heading).toBeVisible();
      // The same button, now first in the conversation's header, before its title
      await vi.waitFor(() => expect(document.activeElement).toBe(button));
      expect(heading.element().parentElement?.firstElementChild?.contains(button)).toBe(true);
      expect(button.getAttribute('aria-expanded')).toBe('false');

      await open.click();
      await expect.element(drawer).toBeVisible();
      await userEvent.keyboard('{Escape}');
      await expect.element(drawer).not.toBeInTheDocument();
      await expect.element(open).toHaveFocus();
    });
  });

  test('at 320px wide nothing scrolls sideways: the side space is the narrow one, and the header puts its summary on a line of its own', async () => {
    await onWindow(TIER_WINDOW.none, async () => {
      expect(TIER_WINDOW.none.width).toBeLessThan(pixels(RAIL_TIER_FROM_REM));
      const { send, first } = savedConversations(generated(SEED));
      window.history.replaceState(null, '', `${BASE}/${first.summary.id}`);
      const screen = await hostedPage(send, `${BASE}/${first.summary.id}`);
      await expect.element(grid(screen, first.answer)).toBeVisible();
      const summary = screen.getByText(headerSummary(1, savedTurn(first.answer, first.prompt).createdAt), { exact: true });
      await expect.element(summary).toBeVisible();

      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth);
      const heading = screen.getByRole('heading', { level: 1, name: first.summary.title, exact: true }).element().getBoundingClientRect();
      expect(summary.element().getBoundingClientRect().top).toBeGreaterThanOrEqual(heading.bottom);
      const list = turnList(screen).element();
      const [column, pane] = [list.getBoundingClientRect(), paneOf(list)];
      expect(column.left - pane.left).toBeCloseTo(pixels(GUTTER_REM.mobile), 0);
      expect(pane.right - column.right).toBeCloseTo(pixels(GUTTER_REM.mobile), 0);
      expect(await axe(screen.container)).toHaveNoViolations();
    });
  });

  test('on a window too short to fill, the panel and its rail give way to the "Chat history" button, however wide', async () => {
    await onWindow(TIER_WINDOW.short, async () => {
      const { send } = savedConversations(generated(SEED));
      const screen = await hostedPage(send);
      await expect.element(historyButton(screen)).toBeVisible();
      expect(screen.getByRole('complementary', { name: 'Chat history' }).elements()).toHaveLength(0);
      expect(screen.getByRole('separator').elements()).toHaveLength(0);
    });
  });

  test("in the drawer a trash button keeps it open while its dialog asks: Keep it returns focus to the button, and Delete moves focus to the drawer's New Chat", async () => {
    await onWindow(TIER_WINDOW.none, async () => {
      const { send, requests, second } = deletable(generated(SEED));
      const screen = await hostedPage(send);
      await historyButton(screen).click();
      const drawer = historyDrawer(screen);
      const trash = drawer.getByRole('button', { name: `Delete conversation ${second.summary.title}`, exact: true });
      await trash.click();
      const confirm = screen.getByRole('alertdialog', { name: 'Delete this conversation?' });
      await confirm.getByRole('button', { name: 'Keep it' }).click();
      await expect.element(confirm).not.toBeInTheDocument();
      await expect.element(trash).toHaveFocus();
      expect(deletes(requests)).toEqual([]);

      await trash.click();
      await confirm.getByRole('button', { name: 'Delete', exact: true }).click();
      await expect.element(drawer.getByRole('link', { name: second.summary.title, exact: true })).not.toBeInTheDocument();
      expect(deletes(requests)).toEqual([{ method: 'DELETE', path: `/api/chat/conversations/${second.summary.id}` }]);
      await expect.element(drawer.getByRole('button', { name: 'New Chat', exact: true })).toHaveFocus();
    });
  });

  test('the answers show their focus ring for the keyboard, not for a click', async () => {
    const { send, replies, first } = savedConversations(generated(SEED));
    // A turn of its question alone, so a click on the answers lands on nothing else that takes focus
    replies.set(`GET /api/chat/conversations/${first.summary.id}`, () => json(200, { conversation: first.summary, turns: [savedTurn({ surfaceId: first.answer.surfaceId, messages: [] }, first.prompt)] }));
    window.history.replaceState(null, '', `${BASE}/${first.summary.id}`);
    const screen = await page(send, `${BASE}/${first.summary.id}`);
    await expect.element(screen.getByText(first.prompt, { exact: true })).toBeVisible();
    const region = conversationRegion(screen);

    await region.click();
    await expect.element(region).toHaveFocus();
    expect(getComputedStyle(region.element()).outlineStyle).toBe('none');
    // On to the question box and back, by keyboard
    await userEvent.keyboard('{Tab}');
    await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
    await expect.element(region).toHaveFocus();
    expect(getComputedStyle(region.element()).outlineStyle).toBe('solid');
    expect(getComputedStyle(region.element()).outlineColor).toBe(colourOf(vars['theme.focus'], region.element()));
  });

  test('a stale answer says so in words and Refresh replaces its data, clearing the mark', async () => {
    const source = generated(SEED);
    const { send, requests, replies, first } = savedConversations(source, { stale: true });
    const refreshPath = `/api/chat/turns/${first.answer.surfaceId}/refresh`;
    const refreshed = { ...savedTurn(answerOf(source, { rows: 3, surfaceId: first.answer.surfaceId }), first.prompt), asOf: LATER };
    replies.set(`POST ${refreshPath}`, () => json(200, { turn: refreshed }));
    const screen = await page(send, `${BASE}/${first.summary.id}`);
    const notice = screen.getByText(/^This data may have changed since/);
    await expect.element(notice).toBeVisible();
    // A text response: the notice and Refresh share one raised block at the column's start
    expectTextResponse(screen, notice.element().parentElement);
    await expect.element(pagerOf(screen, first.answer)).toHaveTextContent(`1-${first.answer.table.rows.length} of ${first.answer.table.rows.length} records`);
    expect(await axe(screen.container)).toHaveNoViolations();

    await screen.getByRole('button', { name: 'Refresh' }).click();
    await expect.element(screen.getByText('1-3 of 3 records')).toBeVisible();
    await expect.element(screen.getByText(/^This data may have changed since/)).not.toBeInTheDocument();
    expect(requests).toContainEqual({ method: 'POST', path: refreshPath });
  });

  test('a failed Refresh keeps the saved answer and says the data could not be refreshed', async () => {
    const { send, replies, first } = savedConversations(generated(SEED), { stale: true });
    replies.set(`POST /api/chat/turns/${first.answer.surfaceId}/refresh`, () => json(500, { error: 'internal' }));
    const screen = await page(send, `${BASE}/${first.summary.id}`);
    await screen.getByRole('button', { name: 'Refresh' }).click();
    await expect.element(screen.getByRole('alert')).toHaveTextContent("Error: The data couldn't be refreshed. Try again.");
    expectTextResponse(screen, screen.getByRole('alert').element().parentElement);
    await expect.element(screen.getByText('1-2 of 2 records')).toBeVisible();
  });

  test("selecting a row of a table with a history source shows that row's edit history, read from that source's route", async () => {
    const source = generated(SEED);
    const historySource = source.fresh();
    const { send, requests, replies, first } = savedConversations(source, { historySource });
    const { table, currency } = first.answer;
    const [row] = table.rows;
    if (row === undefined) {throw new Error('expected a row');}
    const { by, after, history } = historyOf(source, table, row);
    // The generic route of contracts/http-api.md: the source and the row's handle, each one path segment
    const route = `/api/chat/datasets/${encodeURIComponent(historySource)}/rows/${encodeURIComponent(String(row['ref']))}/history`;
    replies.set(`GET ${route}`, () => json(200, history));
    const screen = await page(send, `${BASE}/${first.summary.id}`);
    const details = screen.getByRole('group', { name: `${table.component.title}: selected row`, exact: true });
    // The details panel shows only once a row is selected (#349)
    await expect.element(screen.getByRole('rowheader', { name: String(row[table.name.key]), exact: true })).toBeVisible();
    await expect.element(details).not.toBeInTheDocument();

    await screen.getByRole('rowheader', { name: String(row[table.name.key]), exact: true }).click();
    await expect.element(details).toBeVisible();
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
    await onFullHeightWindow(async () => {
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
  });

  test("every request the page sends carries credentials 'same-origin': list, me, open, row history, Refresh, turn, action and delete", async () => {
    await onFullHeightWindow(async () => {
      const source = generated(SEED);
      const historySource = source.fresh();
      const saved = savedConversations(source, { stale: true, historySource });
      const { first } = saved;
      const id = first.summary.id;
      const [row] = first.answer.table.rows;
      if (row === undefined) {throw new Error('expected a row');}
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
      await expect.element(screen.getByText('1-3 of 3 records')).toBeVisible();
      await ask(screen, prompt);
      await cancelButton(screen).click();
      await expect.element(screen.getByText(say({ id: KEYS.form.Cancelled }), { exact: true })).toBeVisible();
      await screen.getByRole('button', { name: `Delete conversation ${first.summary.title}`, exact: true }).click();
      await screen.getByRole('button', { name: 'Delete', exact: true }).click();
      await vi.waitFor(() => expect(window.location.pathname).toBe(BASE));

      expect(requests.map(({ path, init }) => `${init?.method ?? 'GET'} ${path}`)).toEqual(
        expect.arrayContaining([
          'GET /api/chat/conversations',
          'GET /api/chat/me',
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
    if (submit === undefined) {throw new Error('no chat.turn.submit span was relayed');}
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
    if (submit === undefined) {throw new Error('no chat.action.submit span was relayed');}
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
