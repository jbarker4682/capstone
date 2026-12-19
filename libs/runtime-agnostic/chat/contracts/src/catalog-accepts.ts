import type { ActionMetadata, ToolResult } from 'runtime-agnostic-shared-data-contracts';
import { chatCatalog } from './catalog.ts';
import type { PlanComponent, PresentationPlan } from './presentation-plan.ts';

// What each catalog component accepts, from what its entry shows (ADR 0042, spec 012 contracts/answer-plan.md
// "Validation and retry"). The issues are model-facing English: the plan is retried with them

export interface PlanAcceptsContext {
  /** Each result this turn's tool calls produced, by its `resultId`. */
  readonly results: ReadonlyMap<string, ToolResult>;
  /** The actions the datasets publish for a user to take (`describe_datasets`), by name. */
  readonly actions: ReadonlyMap<string, ActionMetadata>;
}

function componentIssue(component: PlanComponent, { results, actions }: PlanAcceptsContext): string | undefined {
  const name = component.component;
  const shows = chatCatalog[name].shows;
  if (shows.kind === 'action') {
    const named = component.action;
    if (named === undefined) {return `${name} needs an action`;}
    const action = actions.get(named);
    if (action === undefined) {return `${name} names action '${named}', which is not offered`;}
    return shows.actionKinds.includes(action.kind) ? undefined : `${name} shows ${shows.actionKinds.join(' or ')} actions; '${named}' is not one`;
  }
  const named = component.resultId;
  if (named === undefined) {return `${name} needs a resultId`;}
  const result = results.get(named);
  if (result === undefined) {return `resultId '${named}' was not produced in this turn`;}
  return shows.accepts(result) ? undefined : `${name} needs ${shows.needs}`;
}

/** The plan's catalog issues, one per offending component; none for a refusal. */
export function checkPlanAccepts(plan: PresentationPlan, context: PlanAcceptsContext): string[] {
  if (plan.outcome === 'refused') {return [];}
  const issues: string[] = [];
  plan.components.forEach((component, index) => {
    const issue = componentIssue(component, context);
    if (issue !== undefined) {issues.push(`components[${index}]: ${issue}`);}
  });
  return issues;
}
