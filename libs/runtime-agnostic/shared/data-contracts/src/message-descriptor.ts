import { z } from 'zod';

/**
 * User-facing text as data: its scoped message key and the values it names. The display layer formats it in the
 * user's locale, so no layer below it writes the words (#239). `id` and `defaultMessage` are formatjs's
 * `MessageDescriptor` fields, and `values` is `formatMessage`'s second argument, so #239 formats a descriptor with no
 * wire change.
 */
export const messageDescriptor = z.strictObject({
  id: z.string().min(1),
  values: z.record(z.string(), z.union([z.string(), z.number()])).optional(),
  /** The `en-US` text, only for keys no message file can list in advance, such as labels derived from a schema. */
  defaultMessage: z.string().optional(),
});
export type MessageDescriptor = z.infer<typeof messageDescriptor>;

/** Messages by key, each a text with `{name}` where a value goes. */
export type Messages = Readonly<Record<string, string>>;

/**
 * The descriptor's text from `messages`, falling back to its `defaultMessage` and then its key, with its values filled
 * in. The service's English for the model and its logs, which stay English (#239); user-facing text is formatted by
 * the display layer.
 */
export function formatDefault(descriptor: MessageDescriptor, messages: Messages): string {
  const text = messages[descriptor.id] ?? descriptor.defaultMessage ?? descriptor.id;
  const values = descriptor.values ?? {};
  return text.replace(/\{(\w+)\}/g, (placeholder, name: string) => (Object.hasOwn(values, name) ? String(values[name]) : placeholder));
}
