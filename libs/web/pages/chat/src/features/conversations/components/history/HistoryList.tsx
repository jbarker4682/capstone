import { Alert, NavList, TrashIcon, vars } from 'design-system';
import type { ConversationSummary } from 'runtime-agnostic-chat-contracts';
import { formatAsOf } from '../../../a2ui/format-value.ts';
import { useFormatMessage } from '../../../a2ui/messages.ts';
import { conversationMessageKeys } from '../../conversation-messages.ts';
import { conversationIdOf, conversationPath } from '../../conversation-path.ts';

export interface HistoryListProps {
  conversations: readonly ConversationSummary[];
  /** The list could not be loaded. */
  failed: boolean;
  /** The conversation on screen, if any. */
  openId: string | undefined;
  /** The page's base path, which each conversation's address starts with. */
  basePath: string;
  /** A turn is running: the open conversation's delete waits for it, since the turn would land in a deleted one. */
  pending: boolean;
  /** Opens a conversation inside the page, by its id. */
  onOpen: (id: string | undefined) => void;
  /** Asks to delete a conversation. */
  onDelete: (conversation: ConversationSummary) => void;
}

/**
 * The history panel's content: the "Recent Conversations" heading, then the conversations, each a link with when it
 * was started under its title (a `<time>`, which the list reads as the link's description, so the link's name stays
 * its title) and its trash button; or why there are none.
 */
export function HistoryList({ conversations, failed, openId, basePath, pending, onOpen, onDelete }: HistoryListProps) {
  const format = useFormatMessage();
  return (
    <>
      <h2 style={{ margin: 0, paddingInline: vars['space.2'], fontSize: vars['font.size.lg'], fontWeight: vars['font.weight.medium'], color: vars['theme.text'] }}>
        {format({ id: conversationMessageKeys.Components.Chat.Conversations.Recent })}
      </h2>
      {failed ? (
        <Alert tone="error">Your conversations couldn&apos;t be loaded.</Alert>
      ) : conversations.length === 0 ? (
        <p style={{ margin: 0, paddingInline: vars['space.2'], color: vars['theme.text-muted'] }}>No conversations yet.</p>
      ) : (
        <NavList
          label="Past conversations"
          items={conversations.map((conversation) => ({
            id: conversation.id,
            href: conversationPath(basePath, conversation.id),
            label: conversation.title,
            description: <time dateTime={conversation.createdAt}>{formatAsOf(conversation.createdAt)}</time>,
            ...(conversation.id === openId && { current: true }),
            action: { label: 'Delete conversation', icon: <TrashIcon />, onPress: () => onDelete(conversation), isDisabled: pending && conversation.id === openId },
          }))}
          onNavigate={(href) => onOpen(conversationIdOf(basePath, href))}
        />
      )}
    </>
  );
}
