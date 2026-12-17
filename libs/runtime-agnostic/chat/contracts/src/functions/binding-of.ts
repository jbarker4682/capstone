import { dataBinding, type DataBinding } from '../zod-schemas/a2ui.ts';
import type { A2UIResponse } from '../zod-schemas/a2ui-registry.ts';
import { bindingsFor } from './bindings-for.ts';
import { propertyOf } from './property-of.ts';

/** A component's binding by property name, when its entry declares that binding. */
export function bindingOf(component: A2UIResponse, binding: string): DataBinding | undefined {
  if (!bindingsFor(component.component).bindings.includes(binding)) {
    return undefined;
  }
  const parsed = dataBinding.safeParse(propertyOf(component, binding));
  return parsed.success ? parsed.data : undefined;
}
