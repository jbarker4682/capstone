import { users } from 'platform-shared-iam-data';
import { changesOf, column, table, text, uuid } from 'platform-shared-iam-data/schema';
import { AUDIT_READER } from 'platform-shared-postgres';
import { chat, CHAT_WRITER } from './domain.ts';

/**
 * One user's conversations (data-model.md "chat.conversations"): the only chat table that changes, by its soft
 * delete, so its change table records the create and the soft delete in the same transaction.
 */
export const conversations = table(chat, 'conversations', {
  kind: 'user-data',
  owner: () => users.id,
  softDelete: true,
  grants: { [CHAT_WRITER]: ['select', 'insert', 'soft-delete'], [AUDIT_READER]: ['select'] },
  columns: {
    id: uuid('id').primaryKey().defaultRandom(),
    // The presentation plan's title is 1 to 80 characters (contracts/answer-plan.md); a prompt's is cut to fit
    title: column(text('title').notNull(), { meta: { pii: 'possible' }, rules: { minLength: 1, maxLength: 80, trim: true } }),
    titleSource: column(text('title_source').notNull(), { rules: { oneOf: ['agent', 'prompt'] } }),
  },
});

export const conversationChanges = changesOf(conversations);
