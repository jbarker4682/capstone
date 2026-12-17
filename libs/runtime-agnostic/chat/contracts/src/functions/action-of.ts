import { componentAction, type ComponentAction } from '../zod-schemas/a2ui.ts';
import type { A2UIResponse } from '../zod-schemas/a2ui-registry.ts';
import { bindingsFor } from './bindings-for.ts';
import { propertyOf } from './property-of.ts';

/** The action a component sends, for a component that sends one. */
export function actionOf(component: A2UIResponse): ComponentAction | undefined {
  const parsed = componentAction.safeParse(propertyOf(component, bindingsFor(component.component).action));
  return parsed.success ? parsed.data : undefined;
}
