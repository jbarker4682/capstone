import type { A2UIBindingName } from '../zod-schemas/a2ui-registry.ts';
import { dataPathOf } from './data-path-of.ts';

/** Where a component's bound data lives in the surface's data model (spec 012 contracts/a2ui-catalog.md). */
export function componentDataPath(componentId: string, binding: A2UIBindingName): string {
  return dataPathOf(componentId, binding);
}
