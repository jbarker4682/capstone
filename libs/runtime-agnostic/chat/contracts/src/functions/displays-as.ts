import type { A2UIDisplayRole } from '../types.ts';
import { A2UI_REGISTRY, type A2UIName, type A2UINameForRole } from '../zod-schemas/a2ui-registry.ts';

/** Whether the component's entry shows that kind of thing, so code reads what a component is from the registry. */
export function displaysAs<Kind extends A2UIDisplayRole['kind']>(name: A2UIName, kind: Kind): name is A2UINameForRole<Kind> {
  return A2UI_REGISTRY[name].shows.kind === kind;
}
