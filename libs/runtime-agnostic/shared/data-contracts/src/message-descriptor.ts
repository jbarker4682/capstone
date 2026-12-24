import { z } from 'zod';

/**
 * A value a message names: text, a number, or another message, formatted first, such as the column a measure's label
 * names (#328).
 */
export type MessageValue = string | number | MessageDescriptor;

/**
 * User-facing text as data: its scoped message key and the values it names. The display layer formats it in the
 * user's locale, so no layer below it writes the words (#239). `id` and `defaultMessage` are formatjs's
 * `MessageDescriptor` fields, and `values` is `formatMessage`'s second argument, so #239 formats a descriptor with no
 * wire change. Declared as a type, since a descriptor can name another and zod cannot infer a recursive type.
 */
export interface MessageDescriptor {
  id: string;
  values?: Record<string, MessageValue> | undefined;
  /**
   * The `en-US` text, for keys whose messages the browser does not load yet: the chat service fills a column label's
   * from the domain's registered messages until the i18n work loads locale files (#352).
   */
  defaultMessage?: string | undefined;
}

export const messageDescriptor: z.ZodType<MessageDescriptor> = z.strictObject({
  id: z.string().min(1),
  values: z.record(z.string(), z.union([z.string(), z.number(), z.lazy(() => messageDescriptor)])).optional(),
  defaultMessage: z.string().optional(),
});

/** Messages by key, each a text with `{name}` where a value goes. */
export type Messages = Readonly<Record<string, string>>;

/**
 * The descriptor's text from `messages`, falling back to its `defaultMessage` and then its key, with its values filled
 * in; a value that is itself a descriptor is formatted first, from the same messages. The service's English for the
 * model and its logs, which stay English (#239); user-facing text is formatted by the display layer.
 */
export function formatDefault(descriptor: MessageDescriptor, messages: Messages): string {
  const text = messages[descriptor.id] ?? descriptor.defaultMessage ?? descriptor.id;
  const values = descriptor.values ?? {};
  return text.replace(/\{(\w+)\}/g, (placeholder, name: string) => {
    const value = Object.hasOwn(values, name) ? values[name] : undefined;
    if (value === undefined) {return placeholder;}
    // The three kinds of value the contract allows: a nested message is formatted, text and numbers are written as is
    return typeof value === 'object' ? formatDefault(value, messages) : String(value);
  });
}
