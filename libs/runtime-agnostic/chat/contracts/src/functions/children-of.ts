import { childList } from '../zod-schemas/a2ui.ts';
import type { A2UIResponse } from '../zod-schemas/a2ui-registry.ts';
import { bindingsFor } from './bindings-for.ts';
import { propertyOf } from './property-of.ts';

/** A layout component's children; none for any other. */
export function childrenOf(component: A2UIResponse): readonly string[] {
  const parsed = childList.safeParse(propertyOf(component, bindingsFor(component.component).children));
  return parsed.success ? parsed.data : [];
}
