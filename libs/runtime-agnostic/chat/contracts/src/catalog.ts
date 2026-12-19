import {
  actionRule,
  columnMetadata,
  constraintsFitType,
  messageDescriptor,
  type ActionMetadata,
  type Measure,
  type Messages,
  type ToolResult,
} from 'runtime-agnostic-shared-data-contracts';
import { z } from 'zod';
import { childList, componentAction, componentId, dataBinding, stateBinding, type ComponentAction, type DataBinding } from './a2ui.ts';

/** Chat's A2UI catalog (spec 012 contracts/a2ui-catalog.md); a URN, not a web address we pretend to own. */
export const CHAT_CATALOG_ID = 'urn:jrb-capstone:a2ui:catalog:chat:v1';

export const ROOT_COMPONENT_ID = 'root';

/** The ISO 4217 code every amount in the surface is formatted with. */
export const CURRENCY_PATH = '/currency';

const title = z.string().min(1);

// A column's and a field's type, role, unit, constraints and value set come from the dataset's column metadata
// (011-T017). The label is user-facing text derived from the schema, so it is a descriptor the page formats (#239)
const { type, role, measure: unit, constraints, values } = columnMetadata.shape;

const layout = z.strictObject({ id: componentId, component: z.literal('Column'), children: childList });

const dataTable = z.strictObject({
  id: componentId,
  component: z.literal('DataTable'),
  title,
  /** The dataset whose rows keep a history, which the page hands back to the history route unread; null for none. */
  historySource: z.string().min(1).nullable(),
  columns: z.array(z.strictObject({ key: componentId, label: messageDescriptor, type, role, measure: unit })).min(1),
  rows: dataBinding,
  totalRows: dataBinding,
  asOf: dataBinding,
});

// One measure the query asked for, labelled as a grouped table labels its measure columns, with the type and unit of
// its value. The `values` binding holds each measure's value by `key`
const card = z.strictObject({
  id: componentId,
  component: z.literal('Card'),
  title,
  measures: z.array(z.strictObject({ key: componentId, label: messageDescriptor, type, measure: unit })).min(1),
  values: dataBinding,
  asOf: dataBinding,
});

// A Form shows one published action (ADR 0069): its fields are the action's columns, its rules and the owner's time
// zone let the browser check before sending what the server checks again. A field's unit formats a sent amount as the
// table and the card format it (#243); optional, so a Form saved before fields had one still reads
const form = z.strictObject({
  id: componentId,
  component: z.literal('Form'),
  title,
  fields: z
    .array(z.strictObject({ key: componentId, label: messageDescriptor, type, constraints, values, measure: unit.optional() }).superRefine(constraintsFitType))
    .min(1),
  rules: z.array(actionRule),
  timeZone: z.string().min(1),
  state: stateBinding,
  action: componentAction,
});

/**
 * A Form's state at its state binding (spec 012 contracts/a2ui-catalog.md): editable, sent with these values, or
 * cancelled. Only a live answer is `pending`; history shows the other two, read-only.
 */
export const formState = z.discriminatedUnion('status', [
  z.strictObject({ status: z.literal('pending') }),
  z.strictObject({ status: z.literal('submitted'), values: z.record(z.string(), z.union([z.string(), z.number()])) }),
  z.strictObject({ status: z.literal('cancelled') }),
]);
export type FormState = z.infer<typeof formState>;

/** What a catalog component shows: other components, one tool result of an accepted kind, or one published action. */
export type CatalogShows =
  | { readonly kind: 'layout' }
  | { readonly kind: 'result'; readonly accepts: (result: ToolResult) => boolean; readonly needs: string }
  | { readonly kind: 'action'; readonly actionKinds: readonly ActionMetadata['kind'][] };

/** One component chat offers through A2UI: its properties, what it shows, and how the model is told about it. */
export interface CatalogEntry {
  readonly schema: { readonly shape: Readonly<Record<string, unknown>> };
  readonly shows: CatalogShows;
  /** The schema of the value at its state binding, for a component with one. */
  readonly state?: z.ZodType;
  /** What the plan prompt tells the model about it; model-facing, English. */
  readonly description: string;
}

const grouped = (result: ToolResult) => result.kind === 'summary' && (result.query.groupBy?.length ?? 0) > 0;

/**
 * Chat's catalog: which design-system-based views it offers and what each shows (owner, 2026-11-18: "actions defined
 * by the db schema, components by the shared UI components library, and chat puts them together abstractly"). The
 * contracts, the service's builders and the page's views all read it; none checks a component name.
 */
export const chatCatalog = {
  Column: { schema: layout, shows: { kind: 'layout' }, description: 'A Column lays out other components.' },
  DataTable: {
    schema: dataTable,
    shows: { kind: 'result', accepts: (result) => result.kind === 'rows' || grouped(result), needs: 'a rows result or a grouped summary' },
    description: 'A DataTable shows a rows result or a grouped summary as a table; name it by its resultId.',
  },
  Card: {
    schema: card,
    shows: { kind: 'result', accepts: (result) => result.kind === 'summary' && !grouped(result), needs: 'a summary without groups' },
    description: 'A Card shows the measures of a summary without groups; name it by its resultId.',
  },
  Form: {
    schema: form,
    shows: { kind: 'action', actionKinds: ['create'] },
    state: formState,
    description:
      'A Form lets the user add a record through a published action. Use one only when the user asks to add something, and name it by its action, from the actions list below only.',
  },
} satisfies Readonly<Record<string, CatalogEntry>>;

export type CatalogName = keyof typeof chatCatalog;
type SchemaOf<Name extends CatalogName> = (typeof chatCatalog)[Name]['schema'];
export type CatalogComponentOf<Name extends CatalogName> = z.infer<SchemaOf<Name>>;

export function isCatalogName(name: string): name is CatalogName {
  return Object.hasOwn(chatCatalog, name);
}

/** The catalog components whose entry shows that kind of thing: layouts, results, or actions. */
export type CatalogNameShowing<Kind extends CatalogShows['kind']> = {
  [Name in CatalogName]: (typeof chatCatalog)[Name]['shows'] extends { readonly kind: Kind } ? Name : never;
}[CatalogName];

/** Whether the component's entry shows that kind of thing, so code reads what a component is from the registry. */
export function isShowing<Kind extends CatalogShows['kind']>(name: CatalogName, kind: Kind): name is CatalogNameShowing<Kind> {
  return chatCatalog[name].shows.kind === kind;
}

/**
 * The keys of the labels chat's components make themselves, scoped as the owner's i18n design has them (#239): one
 * per aggregate a measure can take (#328).
 */
export const catalogMessageKeys = {
  Components: {
    Chat: {
      A2ui: {
        Measure: {
          Sum: 'components.chat.a2ui.measure.sum',
          Avg: 'components.chat.a2ui.measure.avg',
          Min: 'components.chat.a2ui.measure.min',
          Max: 'components.chat.a2ui.measure.max',
          Count: 'components.chat.a2ui.measure.count',
        },
      },
    },
  },
};

const MEASURE = catalogMessageKeys.Components.Chat.A2ui.Measure;

/**
 * Each aggregate's label key, typed by the aggregates a query can ask for, so a new one fails to compile until it has
 * a label; a builder looks its key up here, never by the aggregate's name.
 */
export const measureMessageKeys: { readonly [Fn in Measure['fn']]: string } = {
  sum: MEASURE.Sum,
  avg: MEASURE.Avg,
  min: MEASURE.Min,
  max: MEASURE.Max,
  count: MEASURE.Count,
};

/** The `en-US` text of each; `{column}` is the measured column's own label, a message descriptor formatted first. */
export const catalogMessages: Messages = {
  [MEASURE.Sum]: 'Total {column}',
  [MEASURE.Avg]: 'Average {column}',
  [MEASURE.Min]: 'Minimum {column}',
  [MEASURE.Max]: 'Maximum {column}',
  [MEASURE.Count]: 'Count of {column}',
};

/** One component of chat's catalog; anything else fails (FR-004). */
export const catalogComponent = z.discriminatedUnion('component', [
  chatCatalog.Column.schema,
  chatCatalog.DataTable.schema,
  chatCatalog.Card.schema,
  chatCatalog.Form.schema,
]);
export type CatalogComponent = z.infer<typeof catalogComponent>;

/** An entry's structural properties, found by the shared schemas they use (`a2ui.ts`), not by their names. */
export interface CatalogEntryParts {
  /** Every property bound to the data model, the state binding included. */
  readonly bindings: readonly string[];
  readonly state: string | undefined;
  readonly children: string | undefined;
  readonly action: string | undefined;
}

export function catalogEntryParts(entry: Pick<CatalogEntry, 'schema'>): CatalogEntryParts {
  const properties = Object.entries(entry.schema.shape);
  const using = (schema: unknown) => properties.find(([, value]) => value === schema)?.[0];
  return {
    bindings: properties.filter(([, value]) => value === dataBinding || value === stateBinding).map(([key]) => key),
    state: using(stateBinding),
    children: using(childList),
    action: using(componentAction),
  };
}

const PARTS: ReadonlyMap<CatalogName, CatalogEntryParts> = new Map(
  Object.entries(chatCatalog).flatMap(([name, entry]) => (isCatalogName(name) ? [[name, catalogEntryParts(entry)]] : [])),
);

/** The structural properties of a catalog component's entry. */
export function partsOf(name: CatalogName): CatalogEntryParts {
  const parts = PARTS.get(name);
  if (parts === undefined) {throw new TypeError(`no catalog entry ${name}`);}
  return parts;
}

// A component's property by a name the registry found; read through the entry so no caller indexes by a fixed name
function propertyOf(component: CatalogComponent, key: string | undefined): unknown {
  return key === undefined ? undefined : Object.entries(component).find(([name]) => name === key)?.[1];
}

/** A layout component's children; none for any other. */
export function childrenOf(component: CatalogComponent): readonly string[] {
  const parsed = childList.safeParse(propertyOf(component, partsOf(component.component).children));
  return parsed.success ? parsed.data : [];
}

/** A component's binding by property name, when its entry declares that binding. */
export function bindingOf(component: CatalogComponent, binding: string): DataBinding | undefined {
  if (!partsOf(component.component).bindings.includes(binding)) {return undefined;}
  const parsed = dataBinding.safeParse(propertyOf(component, binding));
  return parsed.success ? parsed.data : undefined;
}

/** A component's own state binding, for a component that has state. */
export function stateBindingOf(component: CatalogComponent): DataBinding | undefined {
  const key = partsOf(component.component).state;
  return key === undefined ? undefined : bindingOf(component, key);
}

/** The action a component sends, for a component that sends one. */
export function actionOf(component: CatalogComponent): ComponentAction | undefined {
  const parsed = componentAction.safeParse(propertyOf(component, partsOf(component.component).action));
  return parsed.success ? parsed.data : undefined;
}

/** The schema of a component's state, for a component that has state. */
export function stateSchemaOf(name: CatalogName): z.ZodType | undefined {
  const entry: CatalogEntry = chatCatalog[name];
  return entry.state;
}

/** A surface's whole component list: unique ids, exactly one `root`, every child defined. */
export const catalogComponents = z
  .array(catalogComponent)
  .min(1)
  .superRefine((components, context) => {
    const ids = new Set<string>();
    for (const item of components) {
      if (ids.has(item.id)) {context.addIssue({ code: 'custom', message: `component id '${item.id}' is repeated` });}
      ids.add(item.id);
    }
    const roots = components.filter((item) => item.id === ROOT_COMPONENT_ID).length;
    if (roots !== 1) {context.addIssue({ code: 'custom', message: `expected one '${ROOT_COMPONENT_ID}' component, found ${roots}` });}
    for (const item of components) {
      for (const child of childrenOf(item)) {
        if (!ids.has(child)) {context.addIssue({ code: 'custom', message: `'${item.id}' names undefined child '${child}'` });}
      }
    }
  });

/** The components a presentation plan can name: every catalog component that shows a result or an action. */
export type PlanComponentName = { [Name in CatalogName]: (typeof chatCatalog)[Name]['shows'] extends { kind: 'layout' } ? never : Name }[CatalogName];

function isPlanComponentName(name: CatalogName): name is PlanComponentName {
  return chatCatalog[name].shows.kind !== 'layout';
}

const [firstPlanName, ...otherPlanNames] = Object.keys(chatCatalog).filter(isCatalogName).filter(isPlanComponentName);
if (firstPlanName === undefined) {throw new TypeError('the catalog has no component a plan can name');}

export const planComponentName = z.enum([firstPlanName, ...otherPlanNames]);

/** What a plan component must name: a result of this turn's tool calls, or an action the datasets publish. */
export function planNeedOf(name: PlanComponentName): 'resultId' | 'action' {
  return chatCatalog[name].shows.kind === 'result' ? 'resultId' : 'action';
}

/** What the plan prompt tells the model about each component a plan can name. */
export function planComponentDescriptions(): readonly string[] {
  return planComponentName.options.map((name) => chatCatalog[name].description);
}

/** Every binding property name in the catalog, so a data path names one of them. */
type BindingKeys<Shape> = { [Key in keyof Shape]: Shape[Key] extends typeof dataBinding ? Key : never }[keyof Shape];
export type CatalogBindingName = { [Name in CatalogName]: BindingKeys<SchemaOf<Name>['shape']> }[CatalogName] & string;

const dataPathOf = (componentId: string, binding: string): string => `/components/${componentId}/${binding}`;

/** Where a component's bound data lives in the surface's data model (spec 012 contracts/a2ui-catalog.md). */
export function componentDataPath(componentId: string, binding: CatalogBindingName): string {
  return dataPathOf(componentId, binding);
}

/** Where a component's own state lives, for a component whose entry has a state binding; undefined for any other. */
export function stateDataPath(componentId: string, name: CatalogName): string | undefined {
  const key = partsOf(name).state;
  return key === undefined ? undefined : dataPathOf(componentId, key);
}
