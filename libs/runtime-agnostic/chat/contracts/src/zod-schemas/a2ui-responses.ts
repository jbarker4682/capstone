import { z } from 'zod';
import { ROOT_COMPONENT_ID } from '../constants.ts';
import { childrenOf } from '../functions/children-of.ts';
import { a2uiResponse } from './a2ui-registry.ts';

/** A surface's whole component list: unique ids, exactly one `root`, every child defined. */
export const a2uiResponses = z
  .array(a2uiResponse)
  .min(1)
  .superRefine((components, context) => {
    const ids = new Set<string>();
    for (const item of components) {
      if (ids.has(item.id)) {
        context.addIssue({ code: 'custom', message: `component id '${item.id}' is repeated` });
      }
      ids.add(item.id);
    }
    const roots = components.filter((item) => item.id === ROOT_COMPONENT_ID).length;
    if (roots !== 1) {
      context.addIssue({ code: 'custom', message: `expected one '${ROOT_COMPONENT_ID}' component, found ${roots}` });
    }
    for (const item of components) {
      for (const child of childrenOf(item)) {
        if (!ids.has(child)) {
          context.addIssue({ code: 'custom', message: `'${item.id}' names undefined child '${child}'` });
        }
      }
    }
  });
