import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describeDomain, type DomainDescriptor } from 'platform-shared-iam-data/schema';
import { chat } from './schema/domain.ts';
import * as schema from './schema/index.ts';

export { auditChat, type ChatAuditQuery } from './audit-chat.ts';
export { conversationTitle, TITLE_MAX_LENGTH } from './operations/conversation-title.ts';
export { type ConversationRow } from './operations/conversation-summary.ts';
export { ConversationNotFoundError } from './operations/errors.ts';
export { getConversation, type TurnRow } from './operations/get-conversation.ts';
export { listConversations } from './operations/list-conversations.ts';
export { modelCallsToday, type ModelCallsTodayOptions } from './operations/model-calls-today.ts';
export { recordTurn } from './operations/record-turn.ts';
export { softDeleteConversation } from './operations/soft-delete-conversation.ts';
export { turnBundle, type TurnBundle } from './operations/turn-bundle.ts';
export { turnSource, type TurnSource } from './operations/turn-source.ts';
export { CHAT_WRITER } from './schema/domain.ts';
export { agentSteps, conversationChanges, conversations, toolCalls, turnEvents, turnResults, turns } from './schema/index.ts';

/**
 * Schema-derived descriptor for `chat` (name, `dependsOn`, source migrations folder, granted group roles, user-data
 * tables, and matched columns). Built with path functions, not `new URL(…, import.meta.url)`, which bundlers treat
 * as an asset.
 */
export const chatDomain: DomainDescriptor = describeDomain(
  chat,
  join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations'),
  schema,
);
