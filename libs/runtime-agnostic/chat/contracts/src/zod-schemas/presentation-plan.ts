import { z } from 'zod';
import { PLAN_MAX_COMPONENTS, PLAN_TITLE_MAX_LENGTH } from '../constants.ts';
import { isA2UIName } from '../functions/is-a2ui-name.ts';
import { planNeedOf } from '../functions/plan-need-of.ts';
import { A2UI_REGISTRY, type A2UIName, type PlanComponentName } from './a2ui-registry.ts';

// The Phase 2 model output (spec 012 contracts/answer-plan.md). Bedrock's structured output refuses length and count
// limits in a schema (handoff.md, Decisions), so the shape sent as the model's `format` has none, and zod enforces
// them on the reply

function isPlanComponentName(name: A2UIName): name is PlanComponentName {
  return A2UI_REGISTRY[name].shows.kind !== 'layout';
}

const [firstPlanName, ...otherPlanNames] = Object.keys(A2UI_REGISTRY).filter(isA2UIName).filter(isPlanComponentName);
if (firstPlanName === undefined) {
  throw new TypeError('the registry has no component a plan can name');
}

/** The components a plan can name: every registry component that shows a result or an action. */
export const planComponentName = z.enum([firstPlanName, ...otherPlanNames]);

const planComponentShape = z.strictObject({
  component: planComponentName,
  resultId: z.string().optional(),
  action: z.string().optional(),
  title: z.string().optional(),
});

const presentationPlanShape = z.union([
  z.strictObject({
    outcome: z.literal('answered'),
    title: z.string(),
    sectionTitle: z.string().optional(),
    components: z.array(planComponentShape),
  }),
  z.strictObject({
    outcome: z.literal('refused'),
    title: z.string(),
    refusalReason: z.string(),
  }),
]);

/** The JSON Schema sent as `ServiceProviderClient` `format` in Phase 2: the plan's shape without its limits. */
export const PRESENTATION_PLAN_FORMAT: Record<string, unknown> = z.toJSONSchema(presentationPlanShape);

function titleIssue(title: string): string | undefined {
  return title.length >= 1 && title.length <= PLAN_TITLE_MAX_LENGTH ? undefined : `must be 1-${PLAN_TITLE_MAX_LENGTH} characters`;
}

/** A Phase 2 reply, checked against the shape and its limits. */
export const presentationPlan = presentationPlanShape.superRefine((plan, context) => {
  const title = titleIssue(plan.title);
  if (title !== undefined) {
    context.addIssue({ code: 'custom', message: title, path: ['title'] });
  }
  if (plan.outcome === 'refused') {
    return;
  }
  if (plan.components.length < 1 || plan.components.length > PLAN_MAX_COMPONENTS) {
    context.addIssue({ code: 'custom', message: `must have 1-${PLAN_MAX_COMPONENTS} components`, path: ['components'] });
  }
  plan.components.forEach((component, index) => {
    const own = component.title === undefined ? undefined : titleIssue(component.title);
    if (own !== undefined) {
      context.addIssue({ code: 'custom', message: own, path: ['components', index, 'title'] });
    }
    // What it must name comes from what its registry entry shows (a2ui-registry.ts)
    const need = planNeedOf(component.component);
    if (component[need] === undefined) {
      context.addIssue({ code: 'custom', message: `${component.component} needs a ${need}`, path: ['components', index, need] });
    }
  });
});
export type PresentationPlan = z.infer<typeof presentationPlan>;
export type PlanComponent = z.infer<typeof planComponentShape>;
