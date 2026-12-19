import type { CatalogComponentOf } from 'runtime-agnostic-chat-contracts';

export type FormComponent = CatalogComponentOf<'Form'>;
export type FormField = FormComponent['fields'][number];
/** What a control holds: text (a date, a text, a chosen value) or a number field's number. */
export type FormValue = string | number;

/**
 * The action's context: each filled field under its column key, in the type the value schema reads. A decimal goes
 * as text (an amount has at most 12 significant digits, which a double holds exactly); an empty field, or a number
 * field's NaN, is left out, so the service names it as required.
 */
export function actionContext(fields: readonly FormField[], values: Readonly<Record<string, FormValue>>): Record<string, unknown> {
  const context: Record<string, unknown> = {};
  for (const field of fields) {
    const value = values[field.key];
    if (value === undefined || value === '' || (typeof value === 'number' && Number.isNaN(value))) {continue;}
    context[field.key] = field.type === 'decimal' ? String(value) : value;
  }
  return context;
}
