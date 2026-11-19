import { users } from 'platform-shared-iam-data';
import { column, jsonb, table, text, uuid } from 'platform-shared-iam-data/schema';
import { CHAT_GRANTS, traceIdColumn } from './columns.ts';
import { conversations } from './conversations.ts';
import { chat } from './domain.ts';

/**
 * One prompt and its outcome, inserted once at its terminal status with its children in one transaction
 * (data-model.md "chat.turns", persistence protocol). Its id is also the A2UI surface id.
 */
export const turns = table(chat, 'turns', {
  kind: 'user-data',
  owner: () => users.id,
  appendOnly: true,
  grants: CHAT_GRANTS,
  // Audit by --trace reads append-only rows directly (they have no change table)
  indexes: [['conversationId'], ['traceId']],
  columns: {
    id: uuid('id').primaryKey().defaultRandom(),
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'restrict' }),
    prompt: column(text('prompt').notNull(), { meta: { pii: 'possible' } }),
    status: column(text('status').notNull(), { rules: { oneOf: ['answered', 'refused', 'failed', 'timed_out', 'aborted'] } }),
    reason: text('reason'),
    sectionTitle: column(text('section_title'), { meta: { pii: 'possible' } }),
    presentationPlan: jsonb('presentation_plan'),
    messages: jsonb('messages').notNull().default([]),
    traceId: traceIdColumn(),
  },
});
