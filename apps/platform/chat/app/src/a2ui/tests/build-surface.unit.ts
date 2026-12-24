import {
  A2UI_VERSION,
  a2uiServerMessage,
  catalogComponents,
  catalogMessages,
  CHAT_CATALOG_ID,
  chatCatalog,
  childrenOf,
  componentDataPath,
  CURRENCY_PATH,
  formatDefault,
  isShowing,
  measureMessageKeys,
  planComponentName,
  ROOT_COMPONENT_ID,
  type A2uiServerMessage,
  type CatalogComponent,
  type Messages,
  type PlanComponent,
  type PlanComponentName,
  type PresentationPlan,
} from 'runtime-agnostic-chat-contracts';
import type { ColumnMetadata, Measure, MessageDescriptor, SummaryResult, ToolResult } from 'runtime-agnostic-shared-data-contracts';
import { generate } from 'tools-test-isolated/generate';
import { z } from 'zod';
import { fixture, rowsOf, SEEDS, summaryOf } from '../../../tests/support/generated-data.ts';
import { buildSurface, measureKey, planComponentId, ROOT_LAYOUT, type SurfaceResult } from '../build-surface.ts';

type Answered = Extract<PresentationPlan, { outcome: 'answered' }>;

const RESULT_NAMES = planComponentName.options.filter((name) => isShowing(name, 'result'));
const ACTION_NAMES = planComponentName.options.filter((name) => isShowing(name, 'action'));

/** The text the composition point registered for a message key; the generated options register one for every column. */
function registered(messages: Messages, id: string): string {
  const text = Object.hasOwn(messages, id) ? messages[id] : undefined;
  if (text === undefined) {throw new RangeError(`no registered message ${id}`);}
  return text;
}

// The labels the published contract gives (spec 012 contracts/a2ui-catalog.md, #328): a column's by the message key
// its metadata carries, with the registered en-US text as its default; a measure's by its aggregate's catalog key,
// naming the measured column's own label
const columnLabel = (column: ColumnMetadata, messages: Messages): MessageDescriptor => ({ id: column.messageKey, defaultMessage: registered(messages, column.messageKey) });

function measuredColumn(result: SummaryResult, item: Measure): ColumnMetadata {
  const measured = result.columns.find((column) => column.key === item.column);
  if (measured === undefined) {throw new RangeError(`the result lists no column ${item.column}`);}
  return measured;
}

// A measure's value as a column: a count is a whole number with no unit; any other has its column's type and unit
function measureColumn(result: SummaryResult, item: Measure, messages: Messages) {
  const measured = measuredColumn(result, item);
  const counted = item.fn === 'count';
  return {
    key: measureKey(item.fn, item.column),
    label: { id: measureMessageKeys[item.fn], values: { column: columnLabel(measured, messages) } },
    type: counted ? 'integer' : measured.type,
    measure: counted ? null : measured.measure,
  };
}

function messagesOf(built: SurfaceResult): A2uiServerMessage[] {
  if (!built.ok) {throw new Error(built.issues.join('; '));}
  return built.messages;
}

function componentsOf(messages: readonly A2uiServerMessage[]): CatalogComponent[] {
  for (const message of messages) {if ('updateComponents' in message) {return catalogComponents.parse(message.updateComponents.components);}}
  throw new Error('no updateComponents message');
}

const shownAt = (messages: readonly A2uiServerMessage[], id: string): CatalogComponent | undefined => componentsOf(messages).find((item) => item.id === id);

const dataAt = (messages: readonly A2uiServerMessage[], path: string): unknown =>
  messages.flatMap((message) => ('updateDataModel' in message && message.updateDataModel.path === path ? [message.updateDataModel.value] : []))[0];

describe.each(SEEDS)('buildSurface (seed %i)', (seed) => {
  const source = fixture(seed);
  const { options, random, fresh } = source;
  const keptRows = rowsOf(source, source.kept, source.dataset(source.kept));
  const unkeptRows = rowsOf(source, source.unkept, source.dataset(source.unkept));
  const grouped = summaryOf(source, source.kept, source.dataset(source.kept), true);
  const totals = summaryOf(source, source.unkept, source.dataset(source.unkept), false);
  const RESULTS: readonly ToolResult[] = [keptRows, unkeptRows, grouped, totals];
  const results = new Map(RESULTS.map((result) => [result.resultId, result]));
  const surfaceId = z.uuid().parse(generate(z.uuid(), { seed: source.seed() }));
  const title = random.word();
  const plan = (components: PlanComponent[]): Answered => ({ outcome: 'answered', title, components });
  const build = (components: PlanComponent[]) => buildSurface(surfaceId, plan(components), results, options);
  const id = planComponentId(0);
  const published = [...options.actions.values()];
  // The entries whose `accepts` takes the result
  const showing = (result: ToolResult): PlanComponentName[] => RESULT_NAMES.filter((name) => isShowing(name, 'result') && chatCatalog[name].shows.accepts(result));

  it('builds each entry that shows a result from every result it accepts: the catalog, a root layout, the component, the currency', () => {
    for (const result of RESULTS) {
      expect(showing(result).length).toBeGreaterThan(0);
      for (const name of showing(result)) {
        const messages = messagesOf(build([{ component: name, resultId: result.resultId }]));
        for (const message of messages) {expect(a2uiServerMessage.safeParse(message).success).toBe(true);}
        expect(messages[0]).toEqual({ version: A2UI_VERSION, createSurface: { surfaceId, catalogId: CHAT_CATALOG_ID } });
        const root = shownAt(messages, ROOT_COMPONENT_ID);
        expect(root?.component).toBe(ROOT_LAYOUT);
        expect(root === undefined ? [] : childrenOf(root)).toEqual([id]);
        expect(shownAt(messages, id)?.component).toBe(name);
        expect(dataAt(messages, CURRENCY_PATH)).toBe(options.currency);
      }
    }
  });

  it('refuses a result an entry does not accept, saying what the entry needs', () => {
    for (const name of RESULT_NAMES) {
      if (!isShowing(name, 'result')) {continue;}
      const { accepts, needs } = chatCatalog[name].shows;
      for (const result of RESULTS.filter((item) => !accepts(item))) {
        const built = build([{ component: name, resultId: result.resultId }]);
        expect(built.ok ? '' : built.issues.join('; ')).toContain(needs);
      }
    }
  });

  it('gives a table of rows each column labelled by its message key and registered text, the rows with their handles, and a history source only for a dataset that keeps one', () => {
    for (const result of [keptRows, unkeptRows]) {
      const dataset = result.query.dataset;
      const messages = messagesOf(build([{ component: 'DataTable', resultId: result.resultId }]));
      expect(shownAt(messages, id)).toEqual({
        id,
        component: 'DataTable',
        title,
        historySource: source.dataset(dataset).history ? dataset : null,
        columns: result.columns.map((column) => ({ key: column.key, label: columnLabel(column, options.messages), type: column.type, role: column.role, measure: column.measure })),
        rows: { path: componentDataPath(id, 'rows') },
        totalRows: { path: componentDataPath(id, 'totalRows') },
        asOf: { path: componentDataPath(id, 'asOf') },
      });
      expect(dataAt(messages, componentDataPath(id, 'rows'))).toEqual(result.rows.map((row) => ({ ...row.values, ref: row.ref })));
      expect([dataAt(messages, componentDataPath(id, 'totalRows')), dataAt(messages, componentDataPath(id, 'asOf'))]).toEqual([result.totalRows, result.asOf]);
    }
  });

  it('gives a grouped summary its group columns, then one column per measure, and no history source: a group is not a row', () => {
    const messages = messagesOf(build([{ component: 'DataTable', resultId: grouped.resultId }]));
    const groups = (grouped.query.groupBy ?? []).flatMap((group) => grouped.columns.filter((column) => column.key === group.column));
    expect(shownAt(messages, id)).toMatchObject({
      historySource: null,
      columns: [
        ...groups.map((column) => ({ key: column.key, label: columnLabel(column, options.messages), type: column.type, role: column.role, measure: column.measure })),
        ...grouped.query.measures.map((item) => ({ ...measureColumn(grouped, item, options.messages), role: 'measure' })),
      ],
    });
    const rows = grouped.rows.map((row) => ({ ...row.values, ...Object.fromEntries(row.measures.map((item) => [measureKey(item.fn, item.column), item.value])) }));
    expect(dataAt(messages, componentDataPath(id, 'rows'))).toEqual(rows);
  });

  it("gives a card every measure the query asked for, under the component's own title, each value from the first row or empty", () => {
    const own = random.word();
    const messages = messagesOf(build([{ component: 'Card', resultId: totals.resultId, title: own }]));
    expect(shownAt(messages, id)).toEqual({
      id,
      component: 'Card',
      title: own,
      measures: totals.query.measures.map((item) => measureColumn(totals, item, options.messages)),
      values: { path: componentDataPath(id, 'values') },
      asOf: { path: componentDataPath(id, 'asOf') },
    });
    const [first] = totals.rows;
    const values = Object.fromEntries(
      totals.query.measures.map((item) => [measureKey(item.fn, item.column), first?.measures.find((value) => value.fn === item.fn && value.column === item.column)?.value ?? null]),
    );
    expect([dataAt(messages, componentDataPath(id, 'values')), dataAt(messages, componentDataPath(id, 'asOf'))]).toEqual([values, totals.asOf]);
  });

  it("gives a form for each published action its columns, labelled by message key and registered text, with their own constraints, choices and unit, the action's rules, the time zone, and a pending state", () => {
    expect(published.length).toBeGreaterThan(0);
    for (const { action, columns } of published) {
      const messages = messagesOf(build([{ component: 'Form', action: action.name }]));
      expect(shownAt(messages, id)).toEqual({
        id,
        component: 'Form',
        title,
        fields: columns.map((column) => ({
          key: column.key,
          label: columnLabel(column, options.messages),
          type: column.type,
          constraints: column.constraints,
          values: column.values,
          measure: column.measure,
        })),
        rules: action.rules,
        timeZone: options.timeZone,
        state: { path: componentDataPath(id, 'state') },
        action: { event: { name: action.name } },
      });
      expect(columns.map((column) => column.key)).toEqual(action.fieldKeys);
      expect(dataAt(messages, componentDataPath(id, 'state'))).toEqual({ status: 'pending' });
    }
  });

  it('puts the components under the root in plan order, each under the id of its place', () => {
    const [action] = published;
    if (action === undefined) {throw new Error('no published action');}
    const items: PlanComponent[] = [
      { component: 'DataTable', resultId: keptRows.resultId },
      { component: 'Card', resultId: totals.resultId },
      { component: 'Form', action: action.action.name },
    ];
    const order = random.bool() ? items : [...items].reverse();
    const messages = messagesOf(build(order));
    const root = shownAt(messages, ROOT_COMPONENT_ID);
    expect(root === undefined ? [] : childrenOf(root)).toEqual(order.map((_item, index) => planComponentId(index)));
    expect(order.map((_item, index) => shownAt(messages, planComponentId(index))?.component)).toEqual(order.map((item) => item.component));
  });

  it('reports a result this turn did not produce, or none, as an issue naming the component, not a surface', () => {
    for (const name of RESULT_NAMES) {
      const missing = fresh();
      const built = build([{ component: name, resultId: missing }]);
      expect(built.ok ? '' : built.issues.join('; ')).toContain(missing);
      expect(build([{ component: name }]).ok).toBe(false);
    }
  });

  it('reports an action the datasets do not publish, an inherited name, or none, as an issue, not a surface', () => {
    for (const name of ACTION_NAMES) {
      const unpublished = fresh();
      const built = build([{ component: name, action: unpublished }]);
      expect(built.ok ? '' : built.issues.join('; ')).toContain(unpublished);
      for (const inherited of ['constructor', 'toString', '__proto__']) {expect(build([{ component: name, action: inherited }]).ok).toBe(false);}
      expect(build([{ component: name }]).ok).toBe(false);
    }
  });

  it('builds nothing when any component has an issue', () => {
    expect(build([{ component: 'DataTable', resultId: keptRows.resultId }, { component: 'Card', resultId: fresh() }]).ok).toBe(false);
  });

  it('labels a column whose message key no domain registered by its key alone, with no text made up for it', () => {
    const messages = messagesOf(buildSurface(surfaceId, plan([{ component: 'DataTable', resultId: keptRows.resultId }]), results, { ...options, messages: {} }));
    const table = shownAt(messages, id);
    const columns = table?.component === 'DataTable' ? table.columns : [];
    expect(columns.map((column) => column.label)).toStrictEqual(keptRows.columns.map((column) => ({ id: column.messageKey })));
  });

  it("formats a measure's label as its aggregate's text naming the column's registered text, from the catalog's messages alone", () => {
    const messages = messagesOf(build([{ component: 'Card', resultId: totals.resultId }]));
    const card = shownAt(messages, id);
    const shown = card?.component === 'Card' ? card.measures.map((item) => formatDefault(item.label, catalogMessages)) : [];
    const expected = totals.query.measures.map((item) =>
      registered(catalogMessages, measureMessageKeys[item.fn]).replace('{column}', registered(options.messages, measuredColumn(totals, item).messageKey)),
    );
    expect(shown).toEqual(expected);
  });
});
