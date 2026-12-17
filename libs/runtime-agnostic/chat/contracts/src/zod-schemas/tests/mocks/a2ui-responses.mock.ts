import { generate, randomSource, type Override, type RandomSource } from 'tools-test-isolated/generate';
import { A2UI_REGISTRY, a2uiResponse, bindingsFor, isA2UIName, ROOT_COMPONENT_ID, type A2UIBindingName, type A2UIName, type A2UIResponse } from '../../../index.ts';

// Every component here is generated from its registry entry's schema, so the tests hold for whatever the entries
// declare; the names, bindings and children come from the registry, not from this file

export const SEEDS = [1, 2, 3, 4, 5, 6];

export const NAMES: readonly A2UIName[] = Object.keys(A2UI_REGISTRY).filter(isA2UIName);
export const LAYOUTS = NAMES.filter((name) => bindingsFor(name).children !== undefined);
const LEAVES = NAMES.filter((name) => bindingsFor(name).children === undefined);
export const ACTING = NAMES.filter((name) => bindingsFor(name).action !== undefined);

/** A generated component of that name, valid for its entry. */
export function make(name: A2UIName, seed: number, overrides: Readonly<Record<string, Override>> = {}): A2UIResponse {
  return a2uiResponse.parse(generate(A2UI_REGISTRY[name].schema, { seed, overrides }));
}

/** A property name the registry found, for an entry the test chose because it has one. */
export function declared(key: string | undefined, what: string): string {
  if (key === undefined) {
    throw new TypeError(`expected ${what}`);
  }
  return key;
}

/** The first item of a list the test knows is not empty. */
export function first<T>(items: readonly T[]): T {
  const [item] = items;
  if (item === undefined) {
    throw new RangeError('expected at least one item');
  }
  return item;
}

/** A component's property by name, read independently of the library's own reader. */
export const propertyOf = (component: A2UIResponse, key: string): unknown => new Map<string, unknown>(Object.entries(component)).get(key);

/** Keys never handed out twice, nor equal to any of `taken`. */
export function freshKeys(random: RandomSource, taken: Iterable<string> = []): () => string {
  const used = new Set(taken);
  return () => {
    let key = random.key();
    while (used.has(key)) {
      key = random.key();
    }
    used.add(key);
    return key;
  };
}

/** A layout component with this id over these children. */
export function layout(id: string, children: readonly string[], seed: number): A2UIResponse {
  const name = randomSource(seed).pick(LAYOUTS);
  const key = declared(bindingsFor(name).children, `${name} to lay out children`);
  return make(name, seed, { '/id': () => id, [`/${key}`]: () => [...children] });
}

/** A whole surface: the root layout over one to four generated components that lay out nothing. */
export function surface(seed: number): A2UIResponse[] {
  const random = randomSource(seed);
  const fresh = freshKeys(random, [ROOT_COMPONENT_ID]);
  const children = Array.from({ length: random.int(1, 4) }, (_, index) => make(random.pick(LEAVES), seed * 100 + index, { '/id': fresh }));
  return [layout(ROOT_COMPONENT_ID, children.map((child) => child.id), seed), ...children];
}

/** Whether a name is a binding some registry entry declares. */
export function isBindingName(name: string): name is A2UIBindingName {
  return NAMES.some((entry) => bindingsFor(entry).bindings.includes(name));
}
