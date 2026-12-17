import type { A2UIName } from '../zod-schemas/a2ui-registry.ts';
import { bindingsFor } from './bindings-for.ts';
import { dataPathOf } from './data-path-of.ts';

/** Where a component's own state lives, for a component whose entry has a state binding; undefined for any other. */
export function stateDataPath(componentId: string, name: A2UIName): string | undefined {
  const key = bindingsFor(name).state;
  return key === undefined ? undefined : dataPathOf(componentId, key);
}
