import { Button, vars } from 'design-system';
import { CHAT_CLASS } from '../../../../chat-page-css.ts';
import { useFormatMessage } from '../../../a2ui/messages.ts';
import { conversationMessageKeys } from '../../conversation-messages.ts';

export interface HistoryButtonProps {
  /** The history drawer is open. */
  open: boolean;
  onOpen: () => void;
}

// Three lines, the usual mark of a list that opens from the side; decorative, so the button is named by its label
function ListIcon() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false" style={{ width: vars['space.4'], height: vars['space.4'], flex: 'none' }}>
      <path d="M2.5 4h11M2.5 8h11M2.5 12h11" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

/**
 * "Chat history": opens the history panel as a drawer where the row has no room for the panel or its rail. The page's
 * stylesheet shows it only in that tier; elsewhere it is `display: none`, out of the accessibility tree.
 */
export function HistoryButton({ open, onOpen }: HistoryButtonProps) {
  const format = useFormatMessage();
  return (
    <span className={CHAT_CLASS.historyButton}>
      <Button
        variant="secondary"
        iconOnly
        aria-label={format({ id: conversationMessageKeys.Components.Chat.Conversations.OpenHistory })}
        aria-expanded={open}
        aria-haspopup="dialog"
        onPress={onOpen}
      >
        <ListIcon />
      </Button>
    </span>
  );
}
