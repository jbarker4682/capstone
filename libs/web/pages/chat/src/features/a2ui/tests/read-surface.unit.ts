import {
  A2UI_REGISTRY,
  A2UI_VERSION,
  a2uiResponse,
  bindingOf,
  bindingsFor,
  CHAT_CATALOG_ID,
  componentDataPath,
  CURRENCY_PATH,
  isA2UIName,
  ROOT_COMPONENT_ID,
  type A2UIBindingName,
  type A2UIName,
  type A2UIResponse,
} from 'runtime-agnostic-chat-contracts';
import { generate, randomSource, type Override, type RandomSource } from 'tools-test-isolated/generate';
import { readSurface, valueAt } from '../read-surface.ts';

// Every component is generated from its catalog entry's schema, and its layouts, children and bindings are found
// through the registry, so the checks hold for whatever the catalog declares

const SEEDS = [1, 2, 3, 4, 5, 6];
const version = A2UI_VERSION;

const NAMES: readonly A2UIName[] = Object.keys(A2UI_REGISTRY).filter(isA2UIName);
const LAYOUTS = NAMES.filter((name) => bindingsFor(name).children !== undefined);
const LEAVES = NAMES.filter((name) => bindingsFor(name).children === undefined);

function isBindingName(name: string): name is A2UIBindingName {
  return NAMES.some((entry) => bindingsFor(entry).bindings.includes(name));
}

function freshKeys(random: RandomSource, taken: Iterable<string>): () => string {
  const used = new Set(taken);
  return () => {
    let key = random.key();
    while (used.has(key)) key = random.key();
    used.add(key);
    return key;
  };
}

function make(name: A2UIName, seed: number, overrides: Readonly<Record<string, Override>>): A2UIResponse {
  return a2uiResponse.parse(generate(A2UI_REGISTRY[name].schema, { seed, overrides }));
}

/** A component that lays out nothing, with this id, and each binding at its place under the id. */
function leaf(name: A2UIName, seed: number, id: string): A2UIResponse {
  const overrides: Record<string, Override> = { '/id': () => id };
  for (const binding of bindingsFor(name).bindings.filter(isBindingName)) overrides[`/${binding}`] = () => ({ path: componentDataPath(id, binding) });
  return make(name, seed, overrides);
}

/** A layout component with this id over these children. */
function layout(id: string, children: readonly string[], seed: number): A2UIResponse {
  const name = randomSource(seed).pick(LAYOUTS);
  const key = bindingsFor(name).children;
  if (key === undefined) throw new TypeError(`${name} lays out no children`);
  return make(name, seed, { '/id': () => id, [`/${key}`]: () => [...children] });
}

describe.each(SEEDS)('readSurface (seed %i)', (seed) => {
  const random = randomSource(seed);
  const fresh = freshKeys(random, [ROOT_COMPONENT_ID]);
  const surfaceId = fresh();
  const create = { version, createSurface: { surfaceId, catalogId: CHAT_CATALOG_ID } };
  const leaves = Array.from({ length: random.int(1, 4) }, (_, index) => leaf(random.pick(LEAVES), seed * 100 + index, fresh()));
  const root = layout(ROOT_COMPONENT_ID, leaves.map((item) => item.id), seed);
  const [first] = leaves;
  if (first === undefined) throw new RangeError('expected a component');
  const components = (list: readonly unknown[]) => ({ version, updateComponents: { surfaceId, components: [...list] } });
  const data = (path: string, value: unknown) => ({ version, updateDataModel: { surfaceId, path, value } });
  const valid = components([root, ...leaves]);

  it('builds the components and the data model from valid messages, each binding read at its path', () => {
    const bound = leaves.flatMap((item) => bindingsFor(item.component).bindings.map((binding) => ({ path: bindingOf(item, binding)?.path ?? '', value: random.word() })));
    const currency = random.word(3, 3).toUpperCase();
    const surface = readSurface([create, valid, ...bound.map(({ path, value }) => data(path, value)), data(CURRENCY_PATH, currency)]);
    expect(surface?.root).toEqual(root);
    for (const item of leaves) expect(surface?.components.get(item.id)).toEqual(item);
    for (const { path, value } of bound) expect(valueAt(surface?.data, path), path).toBe(value);
    expect(valueAt(surface?.data, CURRENCY_PATH)).toBe(currency);
  });

  it('reaches components through every layout, not only the root', () => {
    const inner = layout(fresh(), leaves.map((item) => item.id), seed + 1);
    const surface = readSurface([create, components([layout(ROOT_COMPONENT_ID, [inner.id], seed), inner, ...leaves])]);
    expect(surface?.components.get(inner.id)).toEqual(inner);
    for (const item of leaves) expect(surface?.components.get(item.id)).toEqual(item);
  });

  it('removes a value when an update carries none, and replaces the whole model with no path', () => {
    const value = random.word();
    const removed = readSurface([create, valid, data(CURRENCY_PATH, value), { version, updateDataModel: { surfaceId, path: CURRENCY_PATH } }]);
    expect(valueAt(removed?.data, CURRENCY_PATH)).toBeUndefined();
    const replaced = readSurface([create, valid, data(CURRENCY_PATH, random.word()), { version, updateDataModel: { surfaceId, value: { currency: value } } }]);
    expect(valueAt(replaced?.data, CURRENCY_PATH)).toBe(value);
  });

  it('decodes ~1 and ~0 in pointer tokens', () => {
    const [a, b, c, d] = [fresh(), fresh(), fresh(), fresh()];
    const value = random.int(0, 999);
    const surface = readSurface([create, valid, data(`/${a}~1${b}/${c}~0${d}`, value)]);
    expect(surface?.data).toEqual({ [`${a}/${b}`]: { [`${c}~${d}`]: value } });
  });

  const cycled = fresh();
  // Every leaf is reached, and only the first twice: through both layouts
  const [left, right] = [fresh(), fresh()];
  const twice = [layout(ROOT_COMPONENT_ID, [left, right], seed), layout(left, leaves.map((item) => item.id), seed + 2), layout(right, [first.id], seed + 3), ...leaves];
  it.each<[string, unknown[]]>([
    ['another catalog', [{ version, createSurface: { surfaceId, catalogId: `urn:${fresh()}` } }, valid]],
    ['no createSurface first', [valid, create]],
    ['a second createSurface', [create, valid, create]],
    ['a deleteSurface', [create, valid, { version, deleteSurface: { surfaceId } }]],
    ['a component the catalog does not have', [create, components([{ id: ROOT_COMPONENT_ID, component: fresh(), [fresh()]: fresh() }])]],
    ['a property its entry does not declare', [create, components([root, { ...first, [fresh()]: random.word() }, ...leaves.slice(1)])]],
    ['no root', [create, components(leaves)]],
    ['a layout cycle', [create, components([layout(ROOT_COMPONENT_ID, [cycled], seed), layout(cycled, [ROOT_COMPONENT_ID], seed + 1)])]],
    ['a component two layouts list', [create, components(twice)]],
    ['another surface', [create, { version, updateComponents: { surfaceId: fresh(), components: [root, ...leaves] } }]],
    ['a message outside the schema', [create, valid, { version, [fresh()]: random.word() }]],
    ['a pointer to __proto__', [create, valid, data('/__proto__/polluted', true)]],
  ])('refuses %s', (_what, messages) => {
    expect(readSurface(messages)).toBeUndefined();
  });
});
