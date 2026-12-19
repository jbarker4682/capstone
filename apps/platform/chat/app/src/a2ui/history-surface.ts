import {
  A2UI_VERSION,
  CHAT_CATALOG_ID,
  CURRENCY_PATH,
  formState,
  isCatalogName,
  partsOf,
  ROOT_COMPONENT_ID,
  stateBindingOf,
  type A2uiServerMessage,
  type CatalogComponent,
  type FormState,
  type PresentationPlan,
} from 'runtime-agnostic-chat-contracts';
import { buildPlanComponent, planComponentId, ROOT_LAYOUT, type SurfaceOptions } from './build-surface.ts';

type AnsweredPlan = Extract<PresentationPlan, { outcome: 'answered' }>;
type ComponentsMessage = Extract<A2uiServerMessage, { updateComponents: unknown }>;
type Component = ComponentsMessage['updateComponents']['components'][number];

/** What the user did with one component's action in a turn, as `chat.turn_events` records it (ADR 0069). */
export interface ActionEvent {
  readonly componentId: string;
  readonly kind: 'submitted' | 'cancelled';
  readonly payload: unknown;
}

const isComponents = (message: A2uiServerMessage): message is ComponentsMessage => 'updateComponents' in message;

// A component with state is live: only the live answer may show it editable
const isLive = (component: Pick<Component, 'component'>): boolean => isCatalogName(component.component) && partsOf(component.component).state !== undefined;

// The property holding a component's children, by its entry; undefined for a component that has none
const childrenKey = (component: Pick<Component, 'component'>): string | undefined =>
  isCatalogName(component.component) ? partsOf(component.component).children : undefined;

// A component's children, read loosely: a layout being emptied is not yet one the catalog accepts
function childrenOf(component: Component): string[] | undefined {
  const key = childrenKey(component);
  if (key === undefined) {return undefined;}
  const children = component[key];
  return Array.isArray(children) ? children.filter((child: unknown): child is string => typeof child === 'string') : [];
}

const withChildren = (component: Component, children: readonly string[]): Component => {
  const key = childrenKey(component);
  return key === undefined ? component : { ...component, [key]: [...children] };
};

const underAny = (path: string | undefined, ids: ReadonlySet<string>): boolean =>
  path !== undefined && [...ids].some((id) => path.startsWith(`/components/${id}/`));

/**
 * The messages without any live component or its data. Each dropped id leaves its parent's children, and a parent left
 * empty goes too, since the page refuses a surface whose children name a missing component (chat-page
 * read-surface.ts, R9-C8); with the root gone, nothing is left to show.
 */
function withoutLive(messages: readonly A2uiServerMessage[]): A2uiServerMessage[] {
  const update = messages.find(isComponents);
  if (update === undefined) {return [...messages];}
  const live = new Set(update.updateComponents.components.filter(isLive).map((item) => item.id));
  if (live.size === 0) {return [...messages];}
  let kept: Component[] = update.updateComponents.components.filter((item) => !live.has(item.id));
  let dropped: ReadonlySet<string> = live;
  while (dropped.size > 0) {
    const emptied = new Set<string>();
    const gone = dropped;
    kept = kept.map((item) => {
      const children = childrenOf(item)?.filter((child) => !gone.has(child));
      if (children === undefined) {return item;}
      if (children.length === 0) {emptied.add(item.id);}
      return withChildren(item, children);
    });
    kept = kept.filter((item) => !emptied.has(item.id));
    dropped = emptied;
  }
  if (!kept.some((item) => item.id === ROOT_COMPONENT_ID)) {return [];}
  return messages.flatMap((message): A2uiServerMessage[] => {
    if (isComponents(message)) {return [{ version: message.version, updateComponents: { ...message.updateComponents, components: kept } }];}
    if ('updateDataModel' in message && underAny(message.updateDataModel.path, live)) {return [];}
    return [message];
  });
}

/**
 * A component's state after the user acted on it: a submit shows the values as they were sent, and a payload that no
 * longer parses shows none rather than failing the turn.
 */
export function actedStateOf(event: Pick<ActionEvent, 'kind' | 'payload'>): FormState {
  if (event.kind === 'cancelled') {return { status: 'cancelled' };}
  const parsed = formState.safeParse({ status: 'submitted', values: event.payload });
  return parsed.success ? parsed.data : { status: 'submitted', values: {} };
}

const dataMessage = (surfaceId: string, path: string, value: unknown): A2uiServerMessage => ({ version: A2UI_VERSION, updateDataModel: { surfaceId, path, value } });

// A surface with an empty root, for a turn whose stored answer was live components alone and so was stored as no
// messages
function emptySurface(surfaceId: string, currency: string): A2uiServerMessage[] {
  const root: Component = withChildren({ id: ROOT_COMPONENT_ID, component: ROOT_LAYOUT }, []);
  return [
    { version: A2UI_VERSION, createSurface: { surfaceId, catalogId: CHAT_CATALOG_ID } },
    { version: A2UI_VERSION, updateComponents: { surfaceId, components: [root] } },
    dataMessage(surfaceId, CURRENCY_PATH, currency),
  ];
}

interface Restored {
  readonly id: string;
  readonly component: CatalogComponent;
  /** Where its state goes, and that state. */
  readonly state: readonly [string, FormState] | undefined;
}

/**
 * A turn's answer as history shows it (ADR 0069, spec 012 contracts/a2ui-catalog.md): never a live component. Every
 * live component and its data are dropped; each one the user acted on comes back read-only at its place in the plan,
 * rebuilt by its own builder, with the state the action left. A turn with nothing left to show is no messages, which
 * the page shows as the prompt alone.
 */
export function historySurface(
  messages: readonly A2uiServerMessage[],
  plan: AnsweredPlan | undefined,
  events: readonly ActionEvent[],
  surfaceId: string,
  options: SurfaceOptions,
): A2uiServerMessage[] {
  const stripped = withoutLive(messages);
  if (plan === undefined || events.length === 0) {return stripped;}
  const byComponent = new Map(events.map((event) => [event.componentId, event]));
  const restored = plan.components.flatMap((item, index): Restored[] => {
    const id = planComponentId(index);
    const event = byComponent.get(id);
    if (event === undefined || partsOf(item.component).action === undefined) {return [];}
    const built = buildPlanComponent(id, item, new Map(), plan.title, options);
    if (typeof built === 'string') {return [];}
    const binding = stateBindingOf(built.component);
    return [{ id, component: built.component, state: binding === undefined ? undefined : [binding.path, actedStateOf(event)] }];
  });
  if (restored.length === 0) {return stripped;}
  const order = plan.components.map((_item, index) => planComponentId(index));
  const rank = (id: string): number => (order.includes(id) ? order.indexOf(id) : order.length);
  const added = restored.map((item) => item.id);
  return (stripped.length > 0 ? stripped : emptySurface(surfaceId, options.currency)).flatMap((message): A2uiServerMessage[] => {
    if (!isComponents(message)) {return [message];}
    const components = message.updateComponents.components.map((item) => {
      const children = item.id === ROOT_COMPONENT_ID ? childrenOf(item) : undefined;
      if (children === undefined) {return item;}
      return withChildren(item, [...children.filter((child) => !added.includes(child)), ...added].sort((a, b) => rank(a) - rank(b)));
    });
    return [
      { version: message.version, updateComponents: { ...message.updateComponents, components: [...components, ...restored.map((item) => item.component)] } },
      ...restored.flatMap((item) => (item.state === undefined ? [] : [dataMessage(message.updateComponents.surfaceId, ...item.state)])),
    ];
  });
}
