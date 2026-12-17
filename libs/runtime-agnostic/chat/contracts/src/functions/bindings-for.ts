import type { A2UIBindings } from '../types.ts';
import { A2UI_REGISTRY, type A2UIName } from '../zod-schemas/a2ui-registry.ts';
import { extractA2UIBindings } from './extract-a2ui-bindings.ts';
import { isA2UIName } from './is-a2ui-name.ts';

const PARTS: ReadonlyMap<A2UIName, A2UIBindings> = new Map(
  Object.entries(A2UI_REGISTRY).flatMap(([name, entry]) => (isA2UIName(name) ? [[name, extractA2UIBindings(entry)]] : [])),
);

/** The structural properties of a registry component's entry. */
export function bindingsFor(name: A2UIName): A2UIBindings {
  const parts = PARTS.get(name);
  if (parts === undefined) {
    throw new TypeError(`no registry entry ${name}`);
  }
  return parts;
}
