import { CHAT_CLASS } from '../../chat-page-css.ts';
import { useOverflow } from '../../features/layout/use-overflow.ts';
import { ANSWER_BLOCK_STYLE } from '../styles.ts';
import type { AnswerBlockProps } from '../types.ts';

// A card holds no control, so while the block's content overflows the block takes a tab stop of its own for a keyboard
// to scroll it (axe scrollable-region-focusable), and none while it fits; its ring shows on keyboard focus only. A
// named group, not a region: a conversation shows many answers, and landmarks are the page's own areas, each named once
export function AnswerBlock({ children }: AnswerBlockProps) {
  const [ref, overflows] = useOverflow();

  return (
    <div
      ref={ref}
      role="group"
      aria-label="Answer"
      {...(overflows && { tabIndex: 0 })}
      className={CHAT_CLASS.focusable}
      style={ANSWER_BLOCK_STYLE}
    >
      {children}
    </div>
  );
}
