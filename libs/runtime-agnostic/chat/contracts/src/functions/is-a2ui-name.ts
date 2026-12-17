import { A2UI_REGISTRY, type A2UIName } from '../zod-schemas/a2ui-registry.ts';

/** Whether a name is one of the registry's own components, never an inherited property such as `toString`. */
export function isA2UIName(name: string): name is A2UIName {
  return Object.hasOwn(A2UI_REGISTRY, name);
}
