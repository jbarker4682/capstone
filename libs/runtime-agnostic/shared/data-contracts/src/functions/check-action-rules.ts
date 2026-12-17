import { RULE_MESSAGE_KEYS } from '../constants.ts';
import type { MessageDescriptor, RuleContext } from '../types.ts';
import type { ActionRule } from '../zod-schemas/metadata.ts';

/** How one rule kind is checked, and what a value that breaks it is refused with. */
interface RuleDefinition {
  /** Whether a present value keeps the rule. */
  readonly holds: (value: unknown, context: RuleContext) => boolean;

  /** The refusal a value that breaks it gets. */
  readonly refusal: MessageDescriptor;
}

// One definition per rule kind; the record's type requires one for every kind the contract declares, so a new kind
// cannot be checked as another. ISO dates compare as text in date order
const ACTION_RULES: { readonly [Kind in ActionRule['kind']]: RuleDefinition } = {
  maxDate: {
    holds: (value, { today }) => typeof value !== 'string' || value <= today,
    refusal: { id: RULE_MESSAGE_KEYS.Contracts.Data.Rules.MaxDate.AfterToday },
  },
};

/**
 * The fields whose values break an action's rules, each with its refusal; empty when every rule holds. A field left
 * out or null breaks no rule: whether it is required is the field's own check (`fieldSchema`).
 */
export function checkActionRules(
  rules: readonly ActionRule[],
  values: Readonly<Record<string, unknown>>,
  context: RuleContext,
): Readonly<Record<string, MessageDescriptor>> {
  const refusals: Record<string, MessageDescriptor> = {};
  for (const rule of rules) {
    const value = values[rule.field];
    const definition = ACTION_RULES[rule.kind];
    if (value !== undefined && value !== null && !definition.holds(value, context)) {
      refusals[rule.field] = definition.refusal;
    }
  }
  return refusals;
}
