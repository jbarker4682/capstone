import type { MessageDescriptor, Messages } from './message-descriptor.ts';
import { actionRule, type ActionRule } from './metadata.ts';

/** Today's date in `timeZone` as `YYYY-MM-DD`; a name that is not an IANA time zone is refused. */
export function todayIn(timeZone: string, now: Date): string {
  let format: Intl.DateTimeFormat;
  try {
    format = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
  } catch {
    throw new TypeError('timeZone must be an IANA time zone name, like America/New_York');
  }
  const parts = new Map(format.formatToParts(now).map((part) => [part.type, part.value]));
  return `${parts.get('year') ?? ''}-${parts.get('month') ?? ''}-${parts.get('day') ?? ''}`;
}

/** The keys of the rules' refusals, scoped as the owner's i18n design has them (#239). */
export const ruleMessageKeys = {
  Contracts: { Data: { Rules: { MaxDate: { AfterToday: 'contracts.data.rules.maxDate.afterToday' } } } },
};

/** The `en-US` text of each rule refusal. */
export const ruleMessages: Messages = {
  [ruleMessageKeys.Contracts.Data.Rules.MaxDate.AfterToday]: 'must not be after today',
};

/** What a rule needs besides the value: today's date in the owner's time zone. */
export interface RuleContext {
  readonly today: string;
}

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
    refusal: { id: ruleMessageKeys.Contracts.Data.Rules.MaxDate.AfterToday },
  },
};

/** The rule kinds the contract declares, each of which `ACTION_RULES` must define. */
export const ACTION_RULE_KINDS: readonly ActionRule['kind'][] = [...actionRule.shape.kind.values];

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
    if (value !== undefined && value !== null && !definition.holds(value, context)) {refusals[rule.field] = definition.refusal;}
  }
  return refusals;
}
