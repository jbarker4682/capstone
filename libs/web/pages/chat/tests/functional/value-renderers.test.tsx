import { DesignSystemRoot } from 'design-system';
import type { ReactNode } from 'react';
import { A2UI_REGISTRY, componentDataPath, rowHistoryResponse, type A2UICardResponse, type MessageDescriptor } from 'runtime-agnostic-chat-contracts';
import { axe } from 'tools-test-isolated';
import { generate } from 'tools-test-isolated/generate';
import { render } from 'tools-test-isolated/react';
import { CHAT_PAGE_MESSAGES as chatPageMessages } from '../../src/container/constants.ts';
import { A2UICardView, cardMessageKeys } from '../../src/features/a2ui/components/views/A2UICardView.tsx';
import { A2UIDataTableView } from '../../src/features/a2ui/components/views/A2UIDataTableView.tsx';
import { formatAsOf, formatCell, NO_VALUE, valueKindOf, type DataTableColumn } from '../../src/features/a2ui/format-value.ts';
import { formatMessage, MessagesProvider, type MessageValues } from '../../src/features/a2ui/messages.ts';
import { TABLE_COLUMN_HINTS } from '../../src/features/a2ui/table-column-hints.ts';
import { renderValue } from '../../src/features/a2ui/value-renderers.tsx';
import { rowHistoryMessageKeys, RowHistory, type LoadHistory } from '../../src/features/history/RowHistory.tsx';
// Outside tests/functional: in browser mode every file there is run as a test (tools-test-isolated functional config)
import { generated, labelOf, NOW, VALUE_TYPES, VALUES, type Cell, type Generated } from '../support/answer-fixture.ts';
import { texts } from '../support/form-input.ts';

// The value renderers (#349) in real Chromium, over generated columns of every kind under keys no domain owns: each
// value in its kind's element, a missing one as the plain mark, and the table, the card and a row's history all
// showing values through them. Expected text comes from the page's own messages and `formatCell`, the text a table's
// filter matches

const SEED = 1;
const CARD = cardMessageKeys.Components.Chat.A2ui.Card;
const HISTORY = rowHistoryMessageKeys.Components.Chat.History;
const COLUMN = A2UI_REGISTRY.DataTable.schema.shape.columns.element;

const say = (descriptor: MessageDescriptor, values?: MessageValues): string => formatMessage(chatPageMessages, descriptor, values);

function shown(ui: ReactNode) {
  return render(
    <DesignSystemRoot>
      <MessagesProvider value={chatPageMessages}>{ui}</MessagesProvider>
    </DesignSystemRoot>,
  );
}

interface Columns {
  readonly currency: string;
  /** A column of each type with no unit, then an amount, each under a fresh key and label. */
  readonly columns: readonly DataTableColumn[];
  /** A value of the column's type, as the wire carries it. */
  readonly value: (column: DataTableColumn) => Cell;
}

function columnsOf(source: Generated): Columns {
  const currency = source.random.word(3, 3).toUpperCase();
  const column = (type: DataTableColumn['type'], measure: DataTableColumn['measure']) =>
    COLUMN.parse(generate(COLUMN, { seed: source.seed(), overrides: { '/key': () => source.fresh(), '/label': () => labelOf(source), '/type': () => type, '/measure': () => measure } }));
  const columns = [...VALUE_TYPES.map((type) => column(type, null)), column('decimal', { unit: 'currency', currency })];
  const values = new Map(columns.map((item) => [item.key, VALUES[item.type](source.random)]));
  return { currency, columns, value: (item) => values.get(item.key) ?? null };
}

/** Each column's value, each in a list item of its own. */
async function valuesShown({ currency, columns, value }: Columns, missing = false) {
  const screen = await shown(
    <ul>
      {columns.map((column) => (
        <li key={column.key}>{renderValue(column, missing ? null : value(column), currency)}</li>
      ))}
    </ul>,
  );
  const items = screen.getByRole('listitem').elements();
  return { screen, items, elementOf: (column: DataTableColumn) => valueElement(items[columns.indexOf(column)]) };
}

/** The element a value is shown in: the one naming its kind. */
function valueElement(inside: Element | undefined): HTMLElement {
  const element = inside?.querySelector('[data-value-type]');
  if (!(element instanceof HTMLElement)) throw new Error('no value element');
  return element;
}

/** A card over the columns as its measures, as the service labels a summary's measures with their columns' labels. */
function cardOf(source: Generated, columns: readonly DataTableColumn[]): A2UICardResponse {
  const id = source.fresh();
  return A2UI_REGISTRY.Card.schema.parse({
    id,
    component: 'Card',
    title: source.fresh(),
    measures: columns.map(({ key, label, type, measure }) => ({ key, label, type, measure })),
    values: { path: componentDataPath(id, 'values') },
    asOf: { path: componentDataPath(id, 'asOf') },
  });
}

describe(`value renderers (seed ${SEED})`, () => {
  test('shows each value in an element naming its kind, with the text a table filter matches', async () => {
    const shape = columnsOf(generated(SEED));
    const { screen, items, elementOf } = await valuesShown(shape);
    expect(items).toHaveLength(shape.columns.length);
    expect(shape.columns.map((column) => elementOf(column).dataset['valueType'])).toEqual(shape.columns.map(valueKindOf));
    expect(shape.columns.map((column) => elementOf(column).textContent)).toEqual(shape.columns.map((column) => formatCell(column, shape.value(column), shape.currency)));
    expect(await axe(screen.container)).toHaveNoViolations();
  });

  test('keeps the value as sent for machines: a number as its data value, a date or a time as its datetime', async () => {
    const shape = columnsOf(generated(SEED));
    const { elementOf } = await valuesShown(shape);
    const numbers = shape.columns.filter((column) => TABLE_COLUMN_HINTS[valueKindOf(column)].numeric === true);
    const times = shape.columns.filter((column) => column.type === 'date' || column.type === 'timestamp');
    expect(numbers.map((column) => elementOf(column)).map((element) => (element instanceof HTMLDataElement ? element.value : element.tagName))).toEqual(
      numbers.map((column) => String(shape.value(column))),
    );
    expect(times.map((column) => elementOf(column)).map((element) => (element instanceof HTMLTimeElement ? element.dateTime : element.tagName))).toEqual(
      times.map((column) => String(shape.value(column))),
    );
  });

  test('shows a missing value of any kind as the plain no-value mark, with no aria-label', async () => {
    const shape = columnsOf(generated(SEED));
    const { screen } = await valuesShown(shape, true);
    expect(texts(screen.getByRole('listitem'))).toEqual(shape.columns.map(() => NO_VALUE));
    expect(screen.container.querySelector('[data-value-type], [aria-label]')).toBeNull();
    expect(await axe(screen.container)).toHaveNoViolations();
  });

  test("lays out each table column by its kind's hints, on its header and its cells, and shows each value in its element", async () => {
    const source = generated(SEED);
    const { currency, columns, value } = columnsOf(source);
    const id = source.fresh();
    const component = A2UI_REGISTRY.DataTable.schema.parse({
      id,
      component: 'DataTable',
      title: source.fresh(),
      historySource: null,
      columns,
      rows: { path: componentDataPath(id, 'rows') },
      totalRows: { path: componentDataPath(id, 'totalRows') },
      asOf: { path: componentDataPath(id, 'asOf') },
    });
    const row = Object.fromEntries(columns.map((column) => [column.key, value(column)]));
    const screen = await shown(<A2UIDataTableView component={component} rows={[row]} boundAsOf={undefined} currency={currency} asOf={null} />);
    const headers = screen.getByRole('columnheader').elements();
    const cells = [...(screen.getByRole('row').elements()[1]?.children ?? [])];
    const hintsOf = (elements: readonly Element[]) => elements.map((element) => ({ numeric: element.hasAttribute('data-numeric'), nowrap: element.hasAttribute('data-nowrap') }));
    const expected = columns.map((column) => {
      const hints = TABLE_COLUMN_HINTS[valueKindOf(column)];
      return { numeric: hints.numeric === true, nowrap: hints.nowrap === true };
    });
    expect(hintsOf(headers)).toEqual(expected);
    expect(hintsOf(cells)).toEqual(expected);
    expect(cells.map((cell) => valueElement(cell).textContent)).toEqual(columns.map((column) => formatCell(column, value(column), currency)));
    expect(await axe(screen.container)).toHaveNoViolations();
  });
});

describe(`the card's values (seed ${SEED})`, () => {
  test('says once that no rows matched when the summary has a value for none of its measures (#348)', async () => {
    const source = generated(SEED);
    const { currency, columns } = columnsOf(source);
    const component = cardOf(source, columns);
    const values = Object.fromEntries(component.measures.map((measure) => [measure.key, null]));
    const screen = await shown(<A2UICardView component={component} values={values} boundAsOf={NOW} currency={currency} asOf={null} />);
    const card = screen.getByRole('article', { name: component.title, exact: true });
    await expect.element(card.getByText(say({ id: CARD.Empty }), { exact: true })).toBeVisible();
    expect(card.getByRole('definition').elements()).toEqual([]);
    expect(await axe(screen.container)).toHaveNoViolations();
  });

  test('shows each measure by its kind, one with no value as the no-value mark beside those with one', async () => {
    const source = generated(SEED);
    const { currency, columns, value } = columnsOf(source);
    const component = cardOf(source, columns);
    const [missing] = columns;
    const values = Object.fromEntries(columns.map((column) => [column.key, column === missing ? null : value(column)]));
    const screen = await shown(<A2UICardView component={component} values={values} boundAsOf={NOW} currency={currency} asOf={null} />);
    const card = screen.getByRole('article', { name: component.title, exact: true });
    await expect.poll(() => texts(card.getByRole('definition'))).toEqual(columns.map((column) => formatCell(column, values[column.key] ?? null, currency)));
    expect(texts(card.getByRole('term'))).toEqual(columns.map((column) => say(column.label)));
    expect(await axe(screen.container)).toHaveNoViolations();
  });

  test("shows the answer's asOf when the card binds none of its own", async () => {
    const source = generated(SEED);
    const { currency, columns, value } = columnsOf(source);
    const component = cardOf(source, columns);
    const values = Object.fromEntries(columns.map((column) => [column.key, value(column)]));
    const screen = await shown(<A2UICardView component={component} values={values} boundAsOf={undefined} currency={currency} asOf={NOW} />);
    const card = screen.getByRole('article', { name: component.title, exact: true });
    await expect.element(card.getByText(say({ id: CARD.AsOf }, { asOf: formatAsOf(NOW) }), { exact: true })).toBeVisible();
  });

  test.each<[string, (source: Generated) => unknown]>([
    ['nothing', () => undefined],
    ['a list', (source) => [source.fresh()]],
    ['a word', (source) => source.fresh()],
  ])('shows its error in its place when its values are %s, not a record', async (_what, bound) => {
    const source = generated(SEED);
    const { currency, columns } = columnsOf(source);
    const screen = await shown(<A2UICardView component={cardOf(source, columns)} values={bound(source)} boundAsOf={NOW} currency={currency} asOf={null} />);
    // The whole alert text, as a screen reader announces it: the hidden "Error: " first
    await expect.element(screen.getByRole('alert')).toHaveTextContent(`Error: ${say({ id: CARD.Unshowable })}`);
    await expect.element(screen.getByRole('article')).not.toBeInTheDocument();
  });
});

describe(`a row's history values (seed ${SEED})`, () => {
  test('shows each change in its column kind elements, as the table shows them', async () => {
    const source = generated(SEED);
    const { currency, columns, value } = columnsOf(source);
    const [changedColumn] = columns;
    if (changedColumn === undefined) throw new Error('expected a column');
    const later = VALUES[changedColumn.type](source.random);
    const [ref, by] = [source.fresh(), source.fresh()];
    const history = rowHistoryResponse.parse({
      events: [
        { at: NOW, kind: 'created', by, ref, changes: columns.map((column) => ({ column: column.key, before: null, after: value(column) })) },
        { at: NOW, kind: 'updated', by, ref, changes: [{ column: changedColumn.key, before: value(changedColumn), after: later }] },
      ],
    });
    const loadHistory: LoadHistory = async () => ({ kind: 'ok', value: history });
    const screen = await shown(<RowHistory historySource={source.fresh()} rowRef={ref} loadHistory={loadHistory} columns={columns} currency={currency} />);
    const list = screen.getByRole('list', { name: say({ id: HISTORY.Label }), exact: true });
    await expect.element(list).toBeVisible();
    for (const column of columns) {
      const line = list.getByText(say({ id: HISTORY.Added }, { column: say(column.label), after: formatCell(column, value(column), currency) }), { exact: true });
      await expect.element(line).toBeVisible();
      expect(valueElement(line.element()).dataset['valueType']).toBe(valueKindOf(column));
    }
    const [before, after] = [formatCell(changedColumn, value(changedColumn), currency), formatCell(changedColumn, later, currency)];
    const changed = list.getByText(say({ id: HISTORY.Changed }, { column: say(changedColumn.label), before, after }), { exact: true });
    await expect.element(changed).toBeVisible();
    expect([...changed.element().querySelectorAll('[data-value-type]')].map((element) => element.textContent)).toEqual([before, after]);
    expect(await axe(screen.container)).toHaveNoViolations();
  });
});
