import { checkActionRules, FIELD_MESSAGE_KEYS, fieldRefusal, fieldSchema, type MessageDescriptor } from 'runtime-agnostic-chat-contracts';
import type { FormComponent } from './action-context.ts';

/**
 * Every field the Form would refuse, each with its refusal, by the checks the service makes (ADR 0069): the field's own
 * check from its metadata (`fieldSchema`, which also refuses a required field left empty), then the action's rules
 * with `today` in the Form's time zone. Empty when the values can be sent; the service checks them again, and its
 * refusals come back as the same descriptors. A refusal names the rule, never the value.
 */
export function formErrors(component: Pick<FormComponent, 'fields' | 'rules'>, context: Readonly<Record<string, unknown>>, today: string): Record<string, MessageDescriptor> {
  const errors: Record<string, MessageDescriptor> = {};
  for (const field of component.fields) {
    const checked = fieldSchema(field).safeParse(context[field.key]);
    if (checked.success) continue;
    const [issue] = checked.error.issues;
    // Every issue fieldSchema raises carries its refusal; the generic one stands for any it might not
    errors[field.key] = (issue === undefined ? undefined : fieldRefusal(issue)) ?? { id: FIELD_MESSAGE_KEYS.Contracts.Data.Fields.Invalid };
  }
  // A field its own check refused keeps that refusal: the rule is about a value it would not send anyway
  for (const [key, refusal] of Object.entries(checkActionRules(component.rules, context, { today }))) errors[key] ??= refusal;
  return errors;
}
