import type { DataBinding } from '../zod-schemas/a2ui.ts';
import type { A2UIResponse } from '../zod-schemas/a2ui-registry.ts';
import { bindingOf } from './binding-of.ts';
import { bindingsFor } from './bindings-for.ts';

/** A component's own state binding, for a component that has state. */
export function stateBindingOf(component: A2UIResponse): DataBinding | undefined {
  const key = bindingsFor(component.component).state;
  return key === undefined ? undefined : bindingOf(component, key);
}
