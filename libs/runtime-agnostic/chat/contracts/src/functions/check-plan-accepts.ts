import type { PlanAcceptsContext } from '../types.ts';
import { A2UI_REGISTRY } from '../zod-schemas/a2ui-registry.ts';
import type { PlanComponent, PresentationPlan } from '../zod-schemas/presentation-plan.ts';

// What each registry component accepts, from what its entry shows (ADR 0042, spec 012 contracts/answer-plan.md
// "Validation and retry"). The issues are model-facing English: the plan is retried with them

function componentIssue(component: PlanComponent, { results, actions }: PlanAcceptsContext): string | undefined {
  const name = component.component;
  const shows = A2UI_REGISTRY[name].shows;
  if (shows.kind === 'action') {
    const named = component.action;
    if (named === undefined) {
      return `${name} needs an action`;
    }
    const action = actions.get(named);
    if (action === undefined) {
      return `${name} names action '${named}', which is not offered`;
    }
    return shows.actionKinds.includes(action.kind) ? undefined : `${name} shows ${shows.actionKinds.join(' or ')} actions; '${named}' is not one`;
  }
  const named = component.resultId;
  if (named === undefined) {
    return `${name} needs a resultId`;
  }
  const result = results.get(named);
  if (result === undefined) {
    return `resultId '${named}' was not produced in this turn`;
  }
  return shows.accepts(result) ? undefined : `${name} needs ${shows.needs}`;
}

/** The plan's registry issues, one per offending component; none for a refusal. */
export function checkPlanAccepts(plan: PresentationPlan, context: PlanAcceptsContext): string[] {
  if (plan.outcome === 'refused') {
    return [];
  }
  const issues: string[] = [];
  plan.components.forEach((component, index) => {
    const issue = componentIssue(component, context);
    if (issue !== undefined) {
      issues.push(`components[${index}]: ${issue}`);
    }
  });
  return issues;
}
