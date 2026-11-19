import { createContext, useContext } from 'react';
import { catalogMessages, fieldMessages, formatDefault, ruleMessages, type MessageDescriptor, type Messages } from 'runtime-agnostic-chat-contracts';

// User-facing text by key (#239): the stand-in for formatjs until #239 picks the library. Shaped like react-intl, a
// provider holds the messages and a hook formats a descriptor, so the swap changes this file and not the views

/** The values a message fills in, by placeholder name. */
export type MessageValues = Readonly<Record<string, string | number>>;

/** The messages every view may show besides its own: the shared checks' refusals and the catalog's own labels. */
export const sharedMessages: Messages = { ...fieldMessages, ...ruleMessages, ...catalogMessages };

const MessagesContext = createContext<Messages>(sharedMessages);

/** Holds the page's messages: the views' defaults merged with any an app overrides (ChatPage). */
export const MessagesProvider = MessagesContext.Provider;

/**
 * A descriptor's text in `messages`: its key's message, else its `defaultMessage`, else the key itself, with each
 * `{name}` filled from the descriptor's values and then `values`.
 */
export function formatMessage(messages: Messages, descriptor: MessageDescriptor, values?: MessageValues): string {
  return formatDefault(values === undefined ? descriptor : { ...descriptor, values: { ...descriptor.values, ...values } }, messages);
}

/** Formats descriptors in the page's messages, as react-intl's `useIntl().formatMessage` does. */
export function useFormatMessage(): (descriptor: MessageDescriptor, values?: MessageValues) => string {
  const messages = useContext(MessagesContext);
  return (descriptor, values) => formatMessage(messages, descriptor, values);
}
