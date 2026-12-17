import type { z } from 'zod';
import type { A2UIBindings, A2UIMetadata } from '../types.ts';
import { childList, componentAction, dataBinding, stateBinding } from '../zod-schemas/a2ui.ts';

/** An entry's structural properties, found by the shared schemas they use (`zod-schemas/a2ui.ts`), not by their names. */
export function extractA2UIBindings(entry: Pick<A2UIMetadata, 'schema'>): A2UIBindings {
  const properties = Object.entries(entry.schema.shape);
  const using = (schema: z.core.$ZodType): string | undefined => properties.find(([, value]) => value === schema)?.[0];
  return {
    action: using(componentAction),
    bindings: properties.filter(([, value]) => value === dataBinding || value === stateBinding).map(([key]) => key),
    children: using(childList),
    state: using(stateBinding),
  };
}
