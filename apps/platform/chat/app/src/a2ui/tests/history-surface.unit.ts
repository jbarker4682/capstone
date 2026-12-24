import {
  a2uiServerMessage,
  catalogComponents,
  CHAT_CATALOG_ID,
  chatCatalog,
  childrenOf,
  CURRENCY_PATH,
  isShowing,
  partsOf,
  planComponentName,
  ROOT_COMPONENT_ID,
  stateBindingOf,
  type A2uiServerMessage,
  type CatalogComponent,
  type PlanComponent,
  type PresentationPlan,
} from 'runtime-agnostic-chat-contracts';
import type { ToolResult } from 'runtime-agnostic-shared-data-contracts';
import { generate } from 'tools-test-isolated/generate';
import { z } from 'zod';
import { fixture, rowsOf, SEEDS } from '../../../tests/support/generated-data.ts';
import { buildSurface, planComponentId, ROOT_LAYOUT } from '../build-surface.ts';
import { actedStateOf, historySurface, type ActionEvent } from '../history-surface.ts';

type Answered = Extract<PresentationPlan, { outcome: 'answered' }>;

// A live component is one whose entry has a state binding: only the live answer may show it editable
const isLive = (item: Pick<CatalogComponent, 'component'>): boolean => partsOf(item.component).state !== undefined;

// What the page checks before it renders (chat-page read-surface.ts): valid messages, every child a defined component,
// no empty layout, exactly one root
function componentsOf(messages: readonly A2uiServerMessage[]): CatalogComponent[] {
  for (const message of messages) {expect(a2uiServerMessage.safeParse(message).success).toBe(true);}
  const update = messages.find((message) => 'updateComponents' in message);
  if (update === undefined || !('updateComponents' in update)) {throw new Error('no updateComponents message');}
  return catalogComponents.parse(update.updateComponents.components);
}

const rootChildren = (components: readonly CatalogComponent[]): readonly string[] => {
  const root = components.find((item) => item.id === ROOT_COMPONENT_ID);
  return root === undefined ? [] : childrenOf(root);
};

const dataAt = (messages: readonly A2uiServerMessage[], path: string): unknown =>
  messages.flatMap((message) => ('updateDataModel' in message && message.updateDataModel.path === path ? [message.updateDataModel.value] : []))[0];

const dataUnder = (messages: readonly A2uiServerMessage[], id: string): unknown[] =>
  messages.flatMap((message) => ('updateDataModel' in message && message.updateDataModel.path?.startsWith(`/components/${id}/`) === true ? [message] : []));

describe.each(SEEDS)('historySurface (seed %i)', (seed) => {
  const source = fixture(seed);
  const { options, random, fresh } = source;
  const rows = rowsOf(source, source.kept, source.dataset(source.kept));
  const results = new Map<string, ToolResult>([[rows.resultId, rows]]);
  const surfaceId = z.uuid().parse(generate(z.uuid(), { seed: source.seed() }));
  const [published] = [...options.actions.values()];
  if (published === undefined) {throw new Error('the fixture publishes no action');}
  // The entries the plans name, read from the registry: one that shows these rows, one that shows an action
  const [shower] = planComponentName.options.filter((name) => isShowing(name, 'result') && chatCatalog[name].shows.accepts(rows));
  const [actor] = planComponentName.options.filter((name) => isShowing(name, 'action'));
  if (shower === undefined || actor === undefined) {throw new Error('the catalog shows no rows or no action');}
  const TABLE: PlanComponent = { component: shower, resultId: rows.resultId };
  const ACTING: PlanComponent = { component: actor, action: published.action.name };
  const plan = (components: PlanComponent[]): Answered => ({ outcome: 'answered', title: random.word(), components });
  const payload = Object.fromEntries(published.columns.map((column) => [column.key, random.bool() ? random.word() : random.int(0, 999)]));
  const submitted = (componentId: string, sent: unknown = payload): ActionEvent => ({ componentId, kind: 'submitted', payload: sent });

  function live(answered: Answered): A2uiServerMessage[] {
    const built = buildSurface(surfaceId, answered, results, options);
    if (!built.ok) {throw new Error(built.issues.join('; '));}
    return built.messages;
  }

  // The state a component shows, at its own state binding
  const stateOf = (messages: readonly A2uiServerMessage[], id: string): unknown => {
    const component = componentsOf(messages).find((item) => item.id === id);
    const binding = component === undefined ? undefined : stateBindingOf(component);
    return binding === undefined ? undefined : dataAt(messages, binding.path);
  };

  it('drops every live component the user has not acted on, its id from its parent, and its data, keeping the rest (R9-C8)', () => {
    const answered = plan([TABLE, ACTING]);
    const messages = live(answered);
    expect(componentsOf(messages).some(isLive)).toBe(true);
    const shown = historySurface(messages, answered, [], surfaceId, options);
    const components = componentsOf(shown);
    expect(components.some(isLive)).toBe(false);
    expect(rootChildren(components)).toEqual([planComponentId(0)]);
    expect(dataUnder(shown, planComponentId(1))).toEqual([]);
    expect(dataUnder(shown, planComponentId(0)).length).toBeGreaterThan(0);
  });

  it('shows nothing for a live component alone the user has not acted on, so no empty layout is left', () => {
    const answered = plan([ACTING]);
    expect(historySurface(live(answered), answered, [], surfaceId, options)).toEqual([]);
  });

  it('puts an acted component back read-only at its place in the plan, as its builder made it, with the values as sent', () => {
    const answered = plan([ACTING, TABLE]);
    const original = componentsOf(live(answered)).find((item) => item.id === planComponentId(0));
    const stored = historySurface(live(answered), answered, [], surfaceId, options);
    const shown = historySurface(stored, answered, [submitted(planComponentId(0))], surfaceId, options);
    const components = componentsOf(shown);
    expect(rootChildren(components)).toEqual([planComponentId(0), planComponentId(1)]);
    expect(components.find((item) => item.id === planComponentId(0))).toEqual(original);
    expect(stateOf(shown, planComponentId(0))).toEqual({ status: 'submitted', values: payload });
  });

  it('rebuilds the surface of an acted component alone, stored as no messages, under the catalog, with the currency', () => {
    const answered = plan([ACTING]);
    const shown = historySurface([], answered, [{ componentId: planComponentId(0), kind: 'cancelled', payload: null }], surfaceId, options);
    const components = componentsOf(shown);
    expect(shown[0]).toMatchObject({ createSurface: { surfaceId, catalogId: CHAT_CATALOG_ID } });
    expect(components.find((item) => item.id === ROOT_COMPONENT_ID)?.component).toBe(ROOT_LAYOUT);
    expect(rootChildren(components)).toEqual([planComponentId(0)]);
    expect(stateOf(shown, planComponentId(0))).toEqual({ status: 'cancelled' });
    expect(dataAt(shown, CURRENCY_PATH)).toBe(options.currency);
  });

  it('shows sent values that no longer parse as none, and ignores an event for a component that takes no action', () => {
    const answered = plan([TABLE, ACTING]);
    const unparsable = { [fresh()]: { [fresh()]: random.int(0, 9) } };
    const acted = [submitted(planComponentId(1), unparsable)];
    const shown = historySurface(live(answered), answered, [...acted, submitted(planComponentId(0))], surfaceId, options);
    expect(componentsOf(shown).map((item) => item.id)).toEqual([ROOT_COMPONENT_ID, planComponentId(0), planComponentId(1)]);
    expect(stateOf(shown, planComponentId(1))).toEqual({ status: 'submitted', values: {} });
    // The event for the component that takes no action changes nothing
    expect(shown).toEqual(historySurface(live(answered), answered, acted, surfaceId, options));
  });
});

describe.each(SEEDS)('actedStateOf (seed %i)', (seed) => {
  const { random, fresh } = fixture(seed);

  it('shows a cancel as cancelled, whatever its payload', () => {
    expect(actedStateOf({ kind: 'cancelled', payload: { [fresh()]: random.word() } })).toEqual({ status: 'cancelled' });
  });

  it('shows a submit with the values as sent, or none when they no longer parse', () => {
    const values = { [fresh()]: random.word(), [fresh()]: random.int(0, 999) };
    expect(actedStateOf({ kind: 'submitted', payload: values })).toEqual({ status: 'submitted', values });
    expect(actedStateOf({ kind: 'submitted', payload: random.word() })).toEqual({ status: 'submitted', values: {} });
  });
});
