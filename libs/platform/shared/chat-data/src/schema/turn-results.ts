import { users } from 'platform-shared-iam-data';
import { column, jsonb, table, text, timestamp, uuid } from 'platform-shared-iam-data/schema';
import { CHAT_GRANTS, spanIdColumn, traceIdColumn } from './columns.ts';
import { chat } from './domain.ts';
import { turns } from './turns.ts';

/**
 * A turn's initial answer snapshot per result id (data-model.md "chat.turn_results"); Refresh and actions write no
 * rows here.
 */
export const turnResults = table(chat, 'turn_results', {
  kind: 'user-data',
  owner: () => users.id,
  appendOnly: true,
  grants: CHAT_GRANTS,
  // The unique key starts with turn_id, so it also serves a turn's results
  indexes: [['traceId']],
  unique: [['turnId', 'resultId']],
  columns: {
    id: uuid('id').primaryKey().defaultRandom(),
    turnId: uuid('turn_id')
      .notNull()
      .references(() => turns.id, { onDelete: 'restrict' }),
    resultId: text('result_id').notNull(),
    reason: column(text('reason').notNull(), { rules: { oneOf: ['answer'] } }),
    toolResult: jsonb('tool_result').notNull(),
    fingerprint: column(text('fingerprint').notNull(), { rules: { pattern: '^[0-9a-f]{64}$' } }),
    asOf: timestamp('as_of', { withTimezone: true }).notNull(),
    traceId: traceIdColumn(),
    spanId: spanIdColumn(),
  },
});
