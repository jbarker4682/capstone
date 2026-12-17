import type { MessageDescriptor, Messages } from '../types.ts';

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
    if (value === undefined) {
      return placeholder;
    }
    // The three kinds of value the contract allows: a nested message is formatted, text and numbers are written as is
    return typeof value === 'object' ? formatDefault(value, messages) : String(value);
  });
}
