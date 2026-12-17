import { A2UI_REGISTRY, type PlanComponentName } from '../zod-schemas/a2ui-registry.ts';

/** What a plan component must name: a result of this turn's tool calls, or an action the datasets publish. */
export function planNeedOf(name: PlanComponentName): 'resultId' | 'action' {
  return A2UI_REGISTRY[name].shows.kind === 'result' ? 'resultId' : 'action';
}
