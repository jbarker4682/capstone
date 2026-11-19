import {
  A2UI_VERSION,
  a2uiServerMessage,
  catalogComponents,
  catalogMessageKeys,
  CHAT_CATALOG_ID,
  chatCatalog,
  componentDataPath,
  CURRENCY_PATH,
  isCatalogName,
  isShowing,
  ROOT_COMPONENT_ID,
  type A2uiServerMessage,
  type CatalogComponent,
  type CatalogComponentOf,
  type CatalogName,
  type CatalogNameShowing,
  type FormState,
  type PlanComponent,
  type PresentationPlan,
} from 'runtime-agnostic-chat-contracts';
import type { ColumnMetadata, Measure, MessageDescriptor, SummaryResult, ToolResult } from 'runtime-agnostic-shared-data-contracts';
import type { Datasets, PublishedAction, PublishedActions } from '../published-actions.ts';

type AnsweredPlan = Extract<PresentationPlan, { outcome: 'answered' }>;
type ResultName = CatalogNameShowing<'result'>;
type ActionName = CatalogNameShowing<'action'>;
type LayoutName = CatalogNameShowing<'layout'>;
type TableColumn = CatalogComponentOf<'DataTable'>['columns'][number];
type CardMeasure = CatalogComponentOf<'Card'>['measures'][number];
type Row = Record<string, string | number | null>;

export type SurfaceResult = { readonly ok: true; readonly messages: A2uiServerMessage[] } | { readonly ok: false; readonly issues: string[] };

/**
 * What every surface of the service is built from: amounts in `currency`, a rule's "today" in `timeZone`, and the
 * datasets and published actions the composition point (`cli.ts`) hands in, so no builder names a domain.
 */
export interface SurfaceOptions {
  readonly currency: string;
  readonly timeZone: string;
  /** The actions the datasets publish, by name: what a component that shows an action may show. */
  readonly actions: PublishedActions;
  /** The datasets, by name: which keep a history their rows can show. */
  readonly datasets: Datasets;
}

/** The surface id of a plan's component at `index`: what `POST /actions` and the history read find it by. */
export const planComponentId = (index: number): string => `c${index + 1}`;

/** A column key as a label: `spentOn` becomes `Spent on`. The metadata carries no labels (catalog.ts). */
export function labelOf(key: string): string {
  const words = key.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/_/g, ' ').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * A column's label: user-facing text the schema defines, keyed by its dataset and column (#239). No message file can
 * list every schema's keys in advance, so its `en-US` text travels as the default.
 */
export const columnLabel = (dataset: string, key: string): MessageDescriptor => ({ id: `data.${dataset}.${key}`, defaultMessage: labelOf(key) });

const measureLabel = (fn: string, column: string): MessageDescriptor => ({
  id: catalogMessageKeys.Components.Chat.A2ui.Measure,
  values: { fn: labelOf(fn), column: labelOf(column).toLowerCase() },
});

/** A measure's own key; groups and measures share one row, so it can't clash with a group column's key. */
export const measureKey = (fn: string, column: string): string => `${fn}_${column}`;

// A measure as a column of its value: a count is a whole number with no unit, any other has its column's type and unit
function measureColumn(result: SummaryResult, measure: Measure): CardMeasure {
  const measured = result.columns.find((column) => column.key === measure.column);
  const counted = measure.fn === 'count';
  return {
    key: measureKey(measure.fn, measure.column),
    label: measureLabel(measure.fn, measure.column),
    type: counted ? 'integer' : (measured?.type ?? 'decimal'),
    measure: counted ? null : (measured?.measure ?? null),
  };
}

const tableColumn = (dataset: string, column: ColumnMetadata): TableColumn => ({
  key: column.key,
  label: columnLabel(dataset, column.key),
  type: column.type,
  role: column.role,
  measure: column.measure,
});

// A grouped summary as a table: the group columns, then one column per measure
function summaryTable(result: SummaryResult): { columns: TableColumn[]; rows: Row[] } {
  const byKey = new Map(result.columns.map((column) => [column.key, column]));
  const groups = (result.query.groupBy ?? []).flatMap((group) => {
    const column = byKey.get(group.column);
    return column === undefined ? [] : [tableColumn(result.query.dataset, column)];
  });
  const measures = result.query.measures.map((measure): TableColumn => ({ ...measureColumn(result, measure), role: 'measure' }));
  const rows = result.rows.map((row) => ({
    ...row.values,
    ...Object.fromEntries(row.measures.map((measure) => [measureKey(measure.fn, measure.column), measure.value])),
  }));
  return { columns: [...groups, ...measures], rows };
}

function tableOf(result: ToolResult): { columns: TableColumn[]; rows: Row[] } {
  if (result.kind === 'summary') return summaryTable(result);
  return { columns: result.columns.map((column) => tableColumn(result.query.dataset, column)), rows: result.rows.map((row) => ({ ...row.values, ref: row.ref })) };
}

// Only a rows result has row handles, and only a dataset with a change table has a history to show for them. Its name
// goes out as an opaque id the page hands back to the history route
function historySourceOf(result: ToolResult, datasets: Datasets): string | null {
  const dataset = result.query.dataset;
  return result.kind === 'rows' && Object.hasOwn(datasets, dataset) && datasets[dataset]?.history === true ? dataset : null;
}

/** One component, and the data model values it reads, by path. */
export interface Built<Name extends CatalogName = CatalogName> {
  readonly component: CatalogComponentOf<Name>;
  readonly data: readonly (readonly [string, unknown])[];
}

interface BuildContext {
  readonly id: string;
  readonly title: string;
  readonly options: SurfaceOptions;
}

// One builder per catalog entry, by what it shows; the mapped types make a new entry without a builder fail to
// compile. A builder states only its own component's properties and bindings
const RESULT_BUILDERS: { readonly [Name in ResultName]: (context: BuildContext, result: ToolResult) => Built<Name> | string } = {
  DataTable: ({ id, title, options }, result) => {
    const { columns, rows } = tableOf(result);
    const path = { rows: componentDataPath(id, 'rows'), totalRows: componentDataPath(id, 'totalRows'), asOf: componentDataPath(id, 'asOf') };
    return {
      component: {
        id,
        component: 'DataTable',
        title,
        historySource: historySourceOf(result, options.datasets),
        columns,
        rows: { path: path.rows },
        totalRows: { path: path.totalRows },
        asOf: { path: path.asOf },
      },
      data: [
        [path.rows, rows],
        [path.totalRows, result.totalRows],
        [path.asOf, result.asOf],
      ],
    };
  },
  // Every measure the query asked for; a measure the query has no row for shows as empty
  Card: ({ id, title }, result) => {
    if (result.kind !== 'summary') return `${id}: needs a summary`;
    const first = result.rows[0];
    const values = Object.fromEntries(
      result.query.measures.map((measure) => [
        measureKey(measure.fn, measure.column),
        first?.measures.find((value) => value.fn === measure.fn && value.column === measure.column)?.value ?? null,
      ]),
    );
    const path = { values: componentDataPath(id, 'values'), asOf: componentDataPath(id, 'asOf') };
    return {
      component: { id, component: 'Card', title, measures: result.query.measures.map((measure) => measureColumn(result, measure)), values: { path: path.values }, asOf: { path: path.asOf } },
      data: [
        [path.values, values],
        [path.asOf, result.asOf],
      ],
    };
  },
};

const ACTION_BUILDERS: { readonly [Name in ActionName]: (context: BuildContext, published: PublishedAction) => Built<Name> | string } = {
  // A Form for a published action (ADR 0069), pending: its fields are the action's columns, each with its own choices,
  // so no query runs, and its rules and the owner's time zone let the browser check what the server checks again
  Form: ({ id, title, options }, { dataset, action, columns }) => {
    const state = componentDataPath(id, 'state');
    const pending: FormState = { status: 'pending' };
    return {
      component: {
        id,
        component: 'Form',
        title,
        fields: columns.map((column) => ({ key: column.key, label: columnLabel(dataset, column.key), type: column.type, constraints: column.constraints, values: column.values })),
        rules: action.rules,
        timeZone: options.timeZone,
        state: { path: state },
        action: { event: { name: action.name } },
      },
      data: [[state, pending]],
    };
  },
};

const LAYOUT_BUILDERS: { readonly [Name in LayoutName]: (id: string, children: readonly string[]) => Built<Name> } = {
  Column: (id, children) => ({ component: { id, component: 'Column', children: [...children] }, data: [] }),
};

const isLayout = (name: CatalogName): name is LayoutName => isShowing(name, 'layout');

/** The layout every surface's root is: the catalog's first layout entry. */
export const ROOT_LAYOUT: LayoutName = (() => {
  const [first] = Object.keys(chatCatalog).filter(isCatalogName).filter(isLayout);
  if (first === undefined) throw new TypeError('the catalog has no layout component for a surface root');
  return first;
})();

/**
 * One plan component, built by its entry's builder from what the entry shows: a result of this turn, or a published
 * action. Issues come back as text, like a plan's, so the caller can retry.
 */
export function buildPlanComponent(id: string, item: PlanComponent, results: ReadonlyMap<string, ToolResult>, fallbackTitle: string, options: SurfaceOptions): Built | string {
  const name = item.component;
  const context: BuildContext = { id, title: item.title ?? fallbackTitle, options };
  if (isShowing(name, 'action')) {
    const published = item.action === undefined ? undefined : options.actions.get(item.action);
    if (published === undefined) return `${id}: action '${item.action ?? ''}' is not offered`;
    const { actionKinds } = chatCatalog[name].shows;
    if (!actionKinds.includes(published.action.kind)) return `${id}: '${published.action.name}' is not an action ${name} shows`;
    return ACTION_BUILDERS[name](context, published);
  }
  if (isShowing(name, 'result')) {
    const result = item.resultId === undefined ? undefined : results.get(item.resultId);
    if (result === undefined) return `${id}: resultId '${item.resultId ?? ''}' was not produced in this turn`;
    const shows = chatCatalog[name].shows;
    if (!shows.accepts(result)) return `${id}: ${name} needs ${shows.needs}`;
    return RESULT_BUILDERS[name](context, result);
  }
  return `${id}: ${item.component} is not a component a plan can name`;
}

/**
 * The surface for an answered plan, built from the plan and this turn's tool results only, so every figure comes from
 * a tool (FR-012). Every message is checked against the A2UI and catalog schemas before it can be streamed (FR-017);
 * issues come back like a plan's, so the caller can retry.
 */
export function buildSurface(surfaceId: string, plan: AnsweredPlan, results: ReadonlyMap<string, ToolResult>, options: SurfaceOptions): SurfaceResult {
  const built: Built[] = [];
  const issues: string[] = [];
  plan.components.forEach((item, index) => {
    const outcome = buildPlanComponent(planComponentId(index), item, results, plan.title, options);
    if (typeof outcome === 'string') issues.push(outcome);
    else built.push(outcome);
  });
  if (issues.length > 0) return { ok: false, issues };
  const root = LAYOUT_BUILDERS[ROOT_LAYOUT](
    ROOT_COMPONENT_ID,
    built.map((item) => item.component.id),
  );
  const components: CatalogComponent[] = [root.component, ...built.map((item) => item.component)];
  const checked = catalogComponents.safeParse(components);
  if (!checked.success) return { ok: false, issues: checked.error.issues.map((issue) => issue.message) };
  const data = (path: string, value: unknown): A2uiServerMessage => ({ version: A2UI_VERSION, updateDataModel: { surfaceId, path, value } });
  const messages: A2uiServerMessage[] = [
    { version: A2UI_VERSION, createSurface: { surfaceId, catalogId: CHAT_CATALOG_ID } },
    { version: A2UI_VERSION, updateComponents: { surfaceId, components } },
    ...built.flatMap((item) => item.data.map(([path, value]) => data(path, value))),
    data(CURRENCY_PATH, options.currency),
  ];
  const invalid = messages.findIndex((message) => !a2uiServerMessage.safeParse(message).success);
  return invalid === -1 ? { ok: true, messages } : { ok: false, issues: [`message ${invalid} is not a valid A2UI message`] };
}
