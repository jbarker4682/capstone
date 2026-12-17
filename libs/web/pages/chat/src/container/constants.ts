import type { Messages, ProgressEvent } from 'runtime-agnostic-chat-contracts';
import { cardMessages } from '../features/a2ui/components/views/A2UICardView.tsx';
import { dataTableMessages } from '../features/a2ui/components/views/A2UIDataTableView.tsx';
import { formMessages } from '../features/a2ui/components/views/A2UIFormView.tsx';
import { surfaceMessages } from '../features/a2ui/components/Surface.tsx';
import { sharedMessages } from '../features/a2ui/messages.ts';
import { conversationMessages } from '../features/conversations/conversation-messages.ts';
import { rowHistoryMessages } from '../features/history/RowHistory.tsx';
import { questionBoxMessages } from '../features/turns/components/QuestionBox.tsx';

/**
 * Every message the page's views show, in `en-US`: the shared checks' and the catalog's,
 * then each view's own: the answers', the history's, and the question box's.
 */
export const CHAT_PAGE_MESSAGES: Messages = {
  ...sharedMessages,
  ...surfaceMessages,
  ...dataTableMessages,
  ...cardMessages,
  ...formMessages,
  ...rowHistoryMessages,
  ...conversationMessages,
  ...questionBoxMessages,
};

/**
 * Friendly progress statuses only (FR-002): never a tool name or what the service is doing internally.
 */
export const PHASE_LABELS: Readonly<Record<ProgressEvent['phase'], string>> = {
  querying_data: 'Querying your data',
  thinking: 'Thinking',
  validating_view: 'Checking the view',
};
