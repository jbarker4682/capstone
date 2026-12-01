import type { Messages } from 'runtime-agnostic-chat-contracts';

/** The keys of the conversation history's text, scoped as the owner's i18n design has them (#239). */
export const conversationMessageKeys = {
  Components: {
    Chat: {
      Conversations: {
        Recent: 'components.chat.conversations.recent',
        OpenHistory: 'components.chat.conversations.openHistory',
      },
    },
  },
};

const KEYS = conversationMessageKeys.Components.Chat.Conversations;

/** Its `en-US` text: the list's heading, and the name of the page's button that opens the history as a drawer. */
export const conversationMessages: Messages = {
  [KEYS.Recent]: 'Recent Conversations',
  [KEYS.OpenHistory]: 'Chat history',
};
