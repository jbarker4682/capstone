import type { A2UIResponse } from '../zod-schemas/a2ui-registry.ts';

/**
 * A component's property by a name the registry found; read through the entry so no caller indexes by a fixed name.
 * Internal: not exported from the library.
 */
export function propertyOf(component: A2UIResponse, key: string | undefined): unknown {
  return key === undefined ? undefined : Object.entries(component).find(([name]) => name === key)?.[1];
}
