import type { z } from 'zod';
import type { A2UIMetadata } from '../types.ts';
import { A2UI_REGISTRY, type A2UIName } from '../zod-schemas/a2ui-registry.ts';

/** The schema of a component's state, for a component that has state. */
export function stateSchemaOf(name: A2UIName): z.ZodType | undefined {
  const entry: A2UIMetadata = A2UI_REGISTRY[name];
  return entry.state;
}
