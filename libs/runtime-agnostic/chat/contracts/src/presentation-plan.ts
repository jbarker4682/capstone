import { z } from 'zod';
import { planComponentName, planNeedOf } from './catalog.ts';

// The Phase 2 model output (spec 012 contracts/answer-plan.md). Bedrock's structured output refuses length and count
// limits in a schema (handoff.md, Decisions), so the shape sent as the model's `format` has none, and zod enforces
// them on the reply

export const PLAN_TITLE_MAX_LENGTH = 80;
export const PLAN_MAX_COMPONENTS = 4;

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
  z.strictObject({ outcome: z.literal('refused'), title: z.string(), refusalReason: z.string() }),
]);

/** The JSON Schema sent as `ServiceProviderClient` `format` in Phase 2: the plan's shape without its limits. */
export const presentationPlanFormat: Record<string, unknown> = z.toJSONSchema(presentationPlanShape);

function titleIssue(title: string): string | undefined {
  return title.length >= 1 && title.length <= PLAN_TITLE_MAX_LENGTH ? undefined : `must be 1-${PLAN_TITLE_MAX_LENGTH} characters`;
}

/** A Phase 2 reply, checked against the shape and its limits. */
export const presentationPlan = presentationPlanShape.superRefine((plan, context) => {
  const title = titleIssue(plan.title);
  if (title !== undefined) context.addIssue({ code: 'custom', message: title, path: ['title'] });
  if (plan.outcome === 'refused') return;
  if (plan.components.length < 1 || plan.components.length > PLAN_MAX_COMPONENTS) {
    context.addIssue({ code: 'custom', message: `must have 1-${PLAN_MAX_COMPONENTS} components`, path: ['components'] });
  }
  plan.components.forEach((component, index) => {
    const own = component.title === undefined ? undefined : titleIssue(component.title);
    if (own !== undefined) context.addIssue({ code: 'custom', message: own, path: ['components', index, 'title'] });
    // What it must name comes from what its catalog entry shows (catalog.ts)
    const need = planNeedOf(component.component);
    if (component[need] === undefined) {
      context.addIssue({ code: 'custom', message: `${component.component} needs a ${need}`, path: ['components', index, need] });
    }
  });
});
export type PresentationPlan = z.infer<typeof presentationPlan>;
export type PlanComponent = z.infer<typeof planComponentShape>;
