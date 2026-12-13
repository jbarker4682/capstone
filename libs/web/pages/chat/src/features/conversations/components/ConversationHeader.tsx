import type { ReactNode } from 'react';
import { CHAT_CLASS } from '../../../chat-page-css.ts';
import { formatAsOf } from '../../a2ui/format-value.ts';

/** The open conversation the header names. */
export interface OpenConversation {
  title: string;
  /** How many questions the conversation shows. */
  questions: number;
  /** When its last answer was recorded (ISO 8601), if it has one. */
  lastAnswer: string | undefined;
}

export interface ConversationHeaderProps {
  /** First in the row: the page's button that opens the history drawer, shown only in the tier without the panel. */
  leading: ReactNode;
  /** The open conversation; none on the welcome, where the row shows only where its leading button does. */
  conversation: OpenConversation | undefined;
}

/** "3 questions · last answer Nov 26, 2026, 4:11 PM", or the count alone before any answer. */
export function conversationSummary(questions: number, lastAnswer: string | undefined): string {
  const count = `${questions} ${questions === 1 ? 'question' : 'questions'}`;
  return lastAnswer === undefined ? count : `${count} · last answer ${formatAsOf(lastAnswer)}`;
}

function Title({ title, questions, lastAnswer }: OpenConversation) {
  return (
    <>
      <h1 title={title} className={CHAT_CLASS.headerTitle}>
        {title}
      </h1>
      {questions > 0 && <p className={CHAT_CLASS.headerSummary}>{conversationSummary(questions, lastAnswer)}</p>}
    </>
  );
}

/**
 * The chat pane's top row. In a conversation it is the one-line header across the pane: the page's h1 (the title, cut
 * with an ellipsis, its full text in `title` and to screen readers) and the summary at the end, as tall as the history
 * panel's top bar, so their bottom borders form one line; in the tier without the panel it wraps the summary onto a
 * line of its own. On the welcome it holds only the leading button, and only in that tier. It is one element in both
 * views, so the button in it stays the same element when a conversation opens from the drawer, and focus returns to it
 * when the drawer closes. Its look is the page's stylesheet (`chatPageCss`), which changes it per tier.
 */
export function ConversationHeader({ leading, conversation }: ConversationHeaderProps) {
  return (
    <div className={CHAT_CLASS.header} {...(conversation === undefined && { 'data-welcome': '' })}>
      {leading}
      {conversation !== undefined && <Title {...conversation} />}
    </div>
  );
}
