import { A2UI_REGISTRY } from '../zod-schemas/a2ui-registry.ts';
import { planComponentName } from '../zod-schemas/presentation-plan.ts';

/** What the plan prompt tells the model about each component a plan can name. */
export function planComponentDescriptions(): readonly string[] {
  return planComponentName.options.map((name) => A2UI_REGISTRY[name].description);
}
