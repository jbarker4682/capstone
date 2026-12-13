import type { OpenConversation } from '../../features/conversations/components/ConversationHeader.tsx';
import type { TurnEntry } from '../types.ts';

/**
 * Computes the conversation header's display values: its `h1` title (`New Chat` for an unsaved first turn,
 * `Conversation` while an opened one is still loading), question count, and latest recorded answer timestamp.
 */
export function headerOf(
  entries: readonly TurnEntry[],
  openTitle: string | undefined,
  openId: string | undefined,
): OpenConversation {
  let lastAnswer: string | undefined;

  for (const entry of entries) {
    if (entry.state === 'answered') {
      lastAnswer = entry.turn.createdAt;
    }
  }

  const fallbackTitle = openId === undefined
    ? 'New Chat'
    : 'Conversation';

  return {
    lastAnswer,
    questions: entries.length,
    title: openTitle ?? fallbackTitle,
  };
}
