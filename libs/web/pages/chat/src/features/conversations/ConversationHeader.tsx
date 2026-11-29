import { BAR_HEIGHT, vars } from 'design-system';
import { formatAsOf } from '../a2ui/format-value.ts';

export interface ConversationHeaderProps {
  title: string;
  /** How many questions the conversation shows. */
  questions: number;
  /** When its last answer was recorded (ISO 8601), if it has one. */
  lastAnswer: string | undefined;
}

/** "3 questions · last answer Nov 26, 2026, 4:11 PM", or the count alone before any answer. */
export function conversationSummary(questions: number, lastAnswer: string | undefined): string {
  const count = `${questions} ${questions === 1 ? 'question' : 'questions'}`;
  return lastAnswer === undefined ? count : `${count} · last answer ${formatAsOf(lastAnswer)}`;
}

/**
 * A conversation's one-line header across the chat area: the page's h1 (the title, cut with an ellipsis, its full
 * text in `title` and to screen readers) at the start, and its summary at the end. It is as tall as the history
 * panel's top bar, so their bottom borders form one line.
 */
export function ConversationHeader({ title, questions, lastAnswer }: ConversationHeaderProps) {
  return (
    <div
      style={{
        flex: 'none',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: vars['space.4'],
        minHeight: BAR_HEIGHT,
        boxSizing: 'border-box',
        paddingInline: vars['space.4'],
        borderBottom: `${vars['border.width']} solid ${vars['theme.border']}`,
      }}
    >
      <h1 title={title} style={{ flex: 1, minWidth: 0, margin: 0, fontSize: '1.25rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {title}
      </h1>
      {questions > 0 && (
        <p style={{ flex: 'none', margin: 0, color: vars['theme.text-muted'], fontSize: vars['font.size.sm'], whiteSpace: 'nowrap' }}>
          {conversationSummary(questions, lastAnswer)}
        </p>
      )}
    </div>
  );
}
