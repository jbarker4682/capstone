import { createContext, createElement, Fragment, isValidElement, useContext, type ReactElement, type ReactNode } from 'react';
import {
  catalogMessages,
  FIELD_MESSAGES,
  formatDefault,
  RULE_MESSAGES,
  type MessageDescriptor,
  type Messages,
  type MessageValue,
} from 'runtime-agnostic-chat-contracts';

// User-facing text by key (#239): the stand-in for formatjs until #239 picks the library. Shaped like react-intl, a
// provider holds the messages and a hook formats a descriptor, so the swap changes this file and not the views

/**
 * The values a message fills in, by placeholder name: text, a number, or another descriptor, such as the column a
 * measure's label names (#328), formatted first.
 */
export type MessageValues = Readonly<Record<string, MessageValue>>;

/** The values of a message that places elements: any message value, or an element put where its placeholder is. */
type MessageParts = Readonly<Record<string, MessageValue | ReactElement>>;

/** The messages every view may show besides its own: the shared checks' refusals and the catalog's own labels. */
export const sharedMessages: Messages = { ...FIELD_MESSAGES, ...RULE_MESSAGES, ...catalogMessages };

const MessagesContext = createContext<Messages>(sharedMessages);

/** Holds the page's messages: the views' defaults merged with any an app overrides (ChatPage). */
export const MessagesProvider = MessagesContext.Provider;

/**
 * A descriptor's text in `messages`: its key's message, else its `defaultMessage`, else the key itself, with each
 * `{name}` filled from the descriptor's values and then `values`. A value that is itself a descriptor is formatted
 * the same way first, in the same messages, so a page's text for a nested key wins over its default.
 */
export function formatMessage(messages: Messages, descriptor: MessageDescriptor, values?: MessageValues): string {
  return formatDefault(values === undefined ? descriptor : { ...descriptor, values: { ...descriptor.values, ...values } }, messages);
}

// Marks where an element goes in the formatted text: a NUL, which no message holds, nor any text the database stores
const SLOT = '\u0000';

/**
 * A descriptor as nodes, for a message that places elements (a value shown in its own element): formatted as
 * `formatMessage` formats it, with each element at its placeholder. react-intl's `formatMessage` returns parts the same
 * way when a value is an element.
 */
export function formatMessageParts(messages: Messages, descriptor: MessageDescriptor, values: MessageParts): ReactNode[] {
  const elements: ReactElement[] = [];
  const text = formatMessage(
    messages,
    descriptor,
    Object.fromEntries(Object.entries(values).map(([name, value]) => [name, isValidElement(value) ? `${SLOT}${elements.push(value) - 1}${SLOT}` : value])),
  );
  // Split at the marks, every other part is an element's index
  return text.split(SLOT).map((part, index) => (index % 2 === 0 ? part : createElement(Fragment, { key: index }, elements[Number(part)])));
}

/** Formats descriptors in the page's messages, as react-intl's `useIntl().formatMessage` does. */
export function useFormatMessage(): (descriptor: MessageDescriptor, values?: MessageValues) => string {
  const messages = useContext(MessagesContext);
  return (descriptor, values) => formatMessage(messages, descriptor, values);
}

/** Formats descriptors that place elements, in the page's messages. */
export function useFormatMessageParts(): (descriptor: MessageDescriptor, values: MessageParts) => ReactNode[] {
  const messages = useContext(MessagesContext);
  return (descriptor, values) => formatMessageParts(messages, descriptor, values);
}
