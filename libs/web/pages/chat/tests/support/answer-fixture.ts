import {
  A2UI_REGISTRY,
  A2UI_VERSION,
  a2uiResponses,
  CHAT_CATALOG_ID,
  componentDataPath,
  CURRENCY_PATH,
  MEASURE_MESSAGE_KEYS,
  meResponse,
  ROOT_COMPONENT_ID,
  rowHistoryResponse,
  type A2UICardResponse,
  type A2UIColumnResponse,
  type A2UIDataTableResponse,
  type A2UIFormResponse,
  type A2UIServerMessage,
  type AnswerEvent,
  type ConversationSummary,
  type ErrorEvent,
  type FormState,
  type MeResponse,
  type MessageDescriptor,
  type RowHistoryResponse,
  type TurnStatus,
  type TurnView,
} from 'runtime-agnostic-chat-contracts';
import { generate, randomSource, type RandomSource } from 'tools-test-isolated/generate';
import { z } from 'zod';

// Generated answers for the chat page's functional tests: every name, label, title, handle and value is drawn from a
// seed, so the page is shown to render any surface of chat's catalog, never one domain's (#222). The components take
// the shapes the chat service's surface builder sends (spec 012 contracts/a2ui-catalog.md) and pass the catalog's own
// schemas. It lives outside tests/functional, where the browser runner takes every file as a test

export const NOW = '2026-11-14T12:00:00Z';
/** A later time: a refreshed answer's, or a later change's. */
export const LATER = '2026-11-15T09:00:00Z';

export type DataTableComponent = A2UIDataTableResponse;
export type DataTableColumn = DataTableComponent['columns'][number];
export type CardComponent = A2UICardResponse;
export type FormComponent = A2UIFormResponse;
export type FormField = FormComponent['fields'][number];
/** A column type, as a table column, a card measure and a form field carry it. */
export type ValueType = FormField['type'];
/** A value as the wire carries it. */
export type Cell = string | number | null;
export type Row = Readonly<Record<string, Cell>>;

const FIELD = A2UI_REGISTRY.Form.schema.shape.fields.element;

/** Every column type, from the catalog's own field schema. */
export const VALUE_TYPES: readonly ValueType[] = FIELD.shape.type.options;

// Real IANA zones at both ends of the offsets, so a Form's today is often not the browser's
const TIME_ZONES = ['UTC', 'Etc/GMT+12', 'Etc/GMT-14'];

export interface Generated {
  readonly random: RandomSource;
  /** A key not drawn before from this source, so no two names, labels, ids or handles clash. */
  readonly fresh: () => string;
  /** A seed for one more generated part, drawn from this source, so everything replays from the test's seed. */
  readonly seed: () => number;
}

export function generated(seed: number): Generated {
  const random = randomSource(seed);
  // A row's handle and the surface's root have fixed names, so no generated key may take them
  const used = new Set(['ref', ROOT_COMPONENT_ID]);
  return {
    random,
    fresh: () => {
      let key = random.key();
      while (used.has(key)) key = random.key();
      used.add(key);
      return key;
    },
    seed: () => random.int(1, 2 ** 31 - 1),
  };
}

/** A label as the service sends one: a key the page has no text for, with its `en-US` default. */
export function labelOf(source: Generated): MessageDescriptor {
  return { id: `${source.fresh()}.${source.fresh()}`, defaultMessage: source.fresh() };
}

/** A value of each type, as the wire carries it. */
export const VALUES: { readonly [Type in ValueType]: (random: RandomSource) => string | number } = {
  text: (random) => random.word(),
  date: (random) => random.date(),
  timestamp: (random) => random.timestamp(),
  decimal: (random) => random.decimal(),
  integer: (random) => random.int(0, 999),
};

export const uuidOf = (source: Generated): string => z.uuid().parse(generate(z.uuid(), { seed: source.seed() }));

/** The constraints of a field that takes any value of its type: `required` and nothing else. */
export function openConstraints(required: boolean): FormField['constraints'] {
  return { required, minLength: null, maxLength: null, trim: false, minValue: null, maxValue: null, pattern: null };
}

/**
 * A field generated from the catalog's field schema under a fresh key and label, open constraints and sometimes a value
 * set of distinct names, as a lookup's values are; `given` replaces any part of it.
 */
export function fieldOf(source: Generated, given: Partial<FormField> = {}): FormField {
  const { random } = source;
  const drawn = FIELD.parse(
    generate(FIELD, {
      seed: source.seed(),
      overrides: {
        '/key': () => source.fresh(),
        '/label': () => labelOf(source),
        '/constraints': () => openConstraints(random.bool()),
        '/values': () => (random.int(0, 2) === 0 ? Array.from({ length: random.int(1, 4) }, () => source.fresh()) : null),
      },
    }),
  );
  return FIELD.parse({ ...drawn, ...given });
}

/** One field of each column type, then one with a value set. */
export function fieldsOf(source: Generated): FormField[] {
  return [...VALUE_TYPES.map((type) => fieldOf(source, { type, values: null })), fieldOf(source, { values: [source.fresh(), source.fresh()] })];
}

/** A Form for a published action of a fresh name, over these fields and rules, in one of the owner's time zones. */
export function formOf(source: Generated, fields: readonly FormField[], rules: FormComponent['rules'] = []): FormComponent {
  const id = source.fresh();
  return A2UI_REGISTRY.Form.schema.parse({
    id,
    component: 'Form',
    title: source.fresh(),
    fields,
    rules,
    timeZone: source.random.pick(TIME_ZONES),
    state: { path: componentDataPath(id, 'state') },
    action: { event: { name: source.fresh() } },
  });
}

export interface TableAnswer {
  readonly component: DataTableComponent;
  readonly rows: readonly Row[];
  /** The text column that heads each row. */
  readonly name: DataTableColumn;
  /** The money column, whose amounts are 1.00 to n.00, so the order by amount is easy to read. */
  readonly amount: DataTableColumn;
}

export interface TableOptions {
  readonly rows: number;
  /** Rows carry their handle (`ref`), as a rows result's do; a summary's groups carry none. Default true. */
  readonly refs?: boolean;
  /** The dataset whose rows keep a history, which the table names; none by default. */
  readonly historySource?: string | null;
}

function tableOf(source: Generated, currency: string, options: TableOptions): TableAnswer {
  const name: DataTableColumn = { key: source.fresh(), label: labelOf(source), type: 'text', role: 'dimension', measure: null };
  const amount: DataTableColumn = { key: source.fresh(), label: labelOf(source), type: 'decimal', role: 'measure', measure: { unit: 'currency', currency } };
  const id = source.fresh();
  const component = A2UI_REGISTRY.DataTable.schema.parse({
    id,
    component: 'DataTable',
    title: source.fresh(),
    historySource: options.historySource ?? null,
    columns: [name, amount],
    rows: { path: componentDataPath(id, 'rows') },
    totalRows: { path: componentDataPath(id, 'totalRows') },
    asOf: { path: componentDataPath(id, 'asOf') },
  });
  const rows = Array.from({ length: options.rows }, (_, index) => rowOf(source, { name, amount }, `${index + 1}.00`, options.refs ?? true));
  return { component, rows, name, amount };
}

/** One more row for a table: a fresh name, this amount, and a fresh handle unless it has none. */
export function rowOf(source: Generated, table: Pick<TableAnswer, 'name' | 'amount'>, amount: string, ref = true): Row {
  return { ...(ref && { ref: source.fresh() }), [table.name.key]: source.fresh(), [table.amount.key]: amount };
}

export interface CardAnswer {
  readonly component: CardComponent;
  /** Each measure's value by key. */
  readonly values: Readonly<Record<string, Cell>>;
}

/** Each measure's value by key, as its type travels; one may be missing, as a summary with no row gives. */
export function cardValuesOf(source: Generated, card: CardComponent, missing = true): Record<string, Cell> {
  const { random } = source;
  return Object.fromEntries(card.measures.map((measure) => [measure.key, missing && random.int(0, 3) === 0 ? null : VALUES[measure.type](random)]));
}

function cardOf(source: Generated, currency: string): CardAnswer {
  const { random } = source;
  const id = source.fresh();
  const component = A2UI_REGISTRY.Card.schema.parse(
    generate(A2UI_REGISTRY.Card.schema, {
      seed: source.seed(),
      overrides: {
        '/id': () => id,
        '/title': () => source.fresh(),
        '/measures/*/key': () => source.fresh(),
        // As the service labels a measure, by the catalog's key for one aggregate with the measured column's own label
        // nested in it, or by a key of its own
        '/measures/*/label': () =>
          random.bool() ? { id: random.pick(Object.values(MEASURE_MESSAGE_KEYS)), values: { column: labelOf(source) } } : labelOf(source),
        '/measures/*/measure': () => (random.bool() ? { unit: 'currency', currency } : null),
        '/values': () => ({ path: componentDataPath(id, 'values') }),
        '/asOf': () => ({ path: componentDataPath(id, 'asOf') }),
      },
    }),
  );
  return { component, values: cardValuesOf(source, component) };
}

export interface Answer {
  /** The surface's id, which is also its turn's. */
  readonly surfaceId: string;
  /** The ISO 4217 code every amount is formatted in. */
  readonly currency: string;
  readonly table: TableAnswer;
  readonly card: CardAnswer;
  readonly form: FormComponent | undefined;
  readonly messages: readonly A2UIServerMessage[];
}

export interface AnswerOptions extends TableOptions {
  /** A new surface unless given, as a refreshed answer keeps its turn's. */
  readonly surfaceId?: string;
  /** A Form after the table and the card, pending, as a live answer shows it. */
  readonly form?: FormComponent;
}

/** A value set at a path of the surface's data model. */
export function dataMessage(surfaceId: string, path: string, value: unknown): A2UIServerMessage {
  return { version: A2UI_VERSION, updateDataModel: { surfaceId, path, value } };
}

/** The messages that set a table's rows, as an answer or an action's reply sends them. */
export function rowsMessages(answer: Pick<Answer, 'surfaceId' | 'table'>, rows: readonly Row[]): A2UIServerMessage[] {
  const { id } = answer.table.component;
  return [dataMessage(answer.surfaceId, componentDataPath(id, 'rows'), rows), dataMessage(answer.surfaceId, componentDataPath(id, 'totalRows'), rows.length)];
}

/** The message that sets a card's values. */
export function valuesMessage(answer: Pick<Answer, 'surfaceId' | 'card'>, values: Readonly<Record<string, Cell>>): A2UIServerMessage {
  return dataMessage(answer.surfaceId, componentDataPath(answer.card.component.id, 'values'), values);
}

/** The message that sets a Form's state: a live answer's, a `POST /actions` reply's, or history's. */
export function formStateMessage(answer: Pick<Answer, 'surfaceId'>, form: FormComponent, state: FormState): A2UIServerMessage {
  return dataMessage(answer.surfaceId, componentDataPath(form.id, 'state'), state);
}

/** A whole answer: the root layout over a table, a card and, when given, a Form, with their data and currency. */
export function answerOf(source: Generated, options: AnswerOptions): Answer {
  const surfaceId = options.surfaceId ?? uuidOf(source);
  const currency = source.random.word(3, 3).toUpperCase();
  const table = tableOf(source, currency, options);
  const card = cardOf(source, currency);
  const { form } = options;
  const shown: readonly (DataTableComponent | CardComponent | FormComponent)[] =
    form === undefined ? [table.component, card.component] : [table.component, card.component, form];
  const root: A2UIColumnResponse ={ id: ROOT_COMPONENT_ID, component: 'Column', children: shown.map((component) => component.id) };
  const messages: A2UIServerMessage[] = [
    { version: A2UI_VERSION, createSurface: { surfaceId, catalogId: CHAT_CATALOG_ID } },
    { version: A2UI_VERSION, updateComponents: { surfaceId, components: a2uiResponses.parse([root, ...shown]) } },
    ...rowsMessages({ surfaceId, table }, table.rows),
    dataMessage(surfaceId, componentDataPath(table.component.id, 'asOf'), NOW),
    valuesMessage({ surfaceId, card }, card.values),
    dataMessage(surfaceId, componentDataPath(card.component.id, 'asOf'), NOW),
    ...(form === undefined ? [] : [formStateMessage({ surfaceId }, form, { status: 'pending' })]),
    dataMessage(surfaceId, CURRENCY_PATH, currency),
  ];
  return { surfaceId, currency, table, card, form, messages };
}

type HistoryEvent = RowHistoryResponse['events'][number];

/** A row's history: created with each column's value, then its amount changed, both by one generated user. */
export function historyOf(source: Generated, table: TableAnswer, row: Row): { readonly by: string; readonly after: string; readonly history: RowHistoryResponse } {
  const ref = row['ref'];
  if (typeof ref !== 'string') throw new TypeError('the row has no handle');
  const by = source.fresh();
  const after = `${source.random.int(100, 999)}.00`;
  const events: HistoryEvent[] = [
    { at: NOW, kind: 'created', by, ref, changes: table.component.columns.map((column) => ({ column: column.key, before: null, after: row[column.key] ?? null })) },
    { at: LATER, kind: 'updated', by, ref, changes: [{ column: table.amount.key, before: row[table.amount.key] ?? null, after }] },
  ];
  return { by, after, history: rowHistoryResponse.parse({ events }) };
}

/** A conversation summary with a fixed id derived from `n`, so tests can tell conversations apart. */
export function conversationSummary(n: number, title: string): ConversationSummary {
  return { id: `0a0b0c0d-0000-4000-8000-${String(n).padStart(12, '0')}`, title, createdAt: NOW, lastActivityAt: NOW };
}

const conversation = conversationSummary(0, 'New conversation');

/** A saved answered turn of a reopened conversation, as `GET /conversations/:id` returns it. */
export function savedTurn(answer: Pick<Answer, 'surfaceId' | 'messages'>, prompt: string, stale = false): TurnView {
  return { id: answer.surfaceId, prompt, status: 'answered', messages: [...answer.messages], asOf: NOW, stale, createdAt: NOW };
}

export function answerEvent(prompt: string, answer: Pick<Answer, 'surfaceId' | 'messages'>): AnswerEvent {
  return { conversation, turn: { ...savedTurn(answer, prompt), status: 'answered' } };
}

export function errorEvent(prompt: string, status: Exclude<TurnStatus, 'answered'>): ErrorEvent {
  return {
    conversation,
    turn: { id: '0a0b0c0d-0000-4000-8000-0000000000bb', prompt, status, messages: [], asOf: null, stale: false, createdAt: NOW },
  };
}

export interface ApiRequest {
  readonly method: string;
  readonly path: string;
}

/** A JSON reply; no body for a status that has none. */
export const json = (status: number, body?: unknown): Response =>
  body === undefined ? new Response(null, { status }) : new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/**
 * A fetch for the page's JSON routes: `handle` answers each request by method and path (undefined is a 404), and
 * `requests` keeps them in order.
 */
export function apiFetch(handle: (request: ApiRequest) => Response | undefined) {
  const requests: ApiRequest[] = [];
  const send: typeof fetch = async (input, init) => {
    const request = { method: init?.method ?? 'GET', path: String(input) };
    requests.push(request);
    return handle(request) ?? json(404, { error: 'not_found' });
  };
  return { send, requests };
}

const frame = (name: string, data: unknown) => `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`;

/**
 * The signed-in person `GET /me` names, generated from its contract; the first name is one word, so it reads the same
 * as the accessible name of the heading that greets it.
 */
export const ME: MeResponse = meResponse.parse(generate(meResponse, { seed: 1, overrides: { '/firstName': (random) => random.word(3, 10) } }));

const isGet = (path: string) => (input: RequestInfo | URL, init: RequestInit | undefined) => (init?.method ?? 'GET') === 'GET' && String(input).endsWith(path);
const isList = isGet('/conversations');
const isMe = isGet('/me');

/**
 * A fetch whose turns each answer with the next of `events`, after a progress event; `gate` holds a turn open. The
 * conversation list the page reads on mount and after each turn is empty, and `GET /me` names `ME`.
 */
export function scriptedFetch(events: readonly (AnswerEvent | ErrorEvent)[], gate?: Promise<void>) {
  const bodies: unknown[] = [];
  let index = 0;
  const send: typeof fetch = async (input, init) => {
    if (isList(input, init)) return json(200, { conversations: [] });
    if (isMe(input, init)) return json(200, ME);
    bodies.push(JSON.parse(String(init?.body)));
    const event = events[Math.min(index++, events.length - 1)];
    const encoder = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      async start(controller) {
        controller.enqueue(encoder.encode(frame('progress', { phase: 'querying_data' })));
        await gate;
        controller.enqueue(encoder.encode(frame(event?.turn.status === 'answered' ? 'answer' : 'error', event)));
        controller.close();
      },
    });
    return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } });
  };
  return { send, bodies };
}

/**
 * A fetch whose one turn answers with `answer`, and whose actions each get the next of `replies` (status and JSON
 * body); `actions` holds each action body sent.
 */
export function actionFetch(answer: AnswerEvent, replies: readonly { readonly status: number; readonly body: unknown }[]) {
  const actions: unknown[] = [];
  const turns = scriptedFetch([answer]);
  let index = 0;
  const send: typeof fetch = async (input, init) => {
    if (isList(input, init) || !String(input).endsWith('/actions')) return turns.send(input, init);
    actions.push(JSON.parse(String(init?.body)));
    const reply = replies[Math.min(index++, replies.length - 1)];
    return json(reply?.status ?? 500, reply?.body ?? { error: 'internal' });
  };
  return { send, actions };
}
