import { users } from 'platform-shared-iam-data';
import { column, integer, jsonb, table, text, uuid } from 'platform-shared-iam-data/schema';
import { CHAT_GRANTS, spanIdColumn, traceIdColumn } from './columns.ts';
import { chat } from './domain.ts';
import { turns } from './turns.ts';

/** One model call of a turn, with what was sent and what came back (data-model.md "chat.agent_steps"). */
export const agentSteps = table(chat, 'agent_steps', {
  kind: 'user-data',
  owner: () => users.id,
  appendOnly: true,
  grants: CHAT_GRANTS,
  indexes: [['turnId'], ['traceId']],
  columns: {
    id: uuid('id').primaryKey().defaultRandom(),
    turnId: uuid('turn_id')
      .notNull()
      .references(() => turns.id, { onDelete: 'restrict' }),
    stepNumber: column(integer('step_number').notNull(), { rules: { minValue: { value: '1', exclusive: false } } }),
    provider: column(text('provider').notNull(), { rules: { oneOf: ['ollama', 'bedrock', 'fake'] } }),
    model: text('model').notNull(),
    messagesSent: jsonb('messages_sent').notNull(),
    // Null when the call timed out or failed before a reply
    rawReply: column(text('raw_reply'), { meta: { pii: 'possible' } }),
    toolCallsRequested: jsonb('tool_calls_requested'),
    validationOutcome: column(text('validation_outcome'), { rules: { oneOf: ['valid', 'invalid', 'error', 'timeout'] } }),
    validationErrors: jsonb('validation_errors'),
    durationMs: column(integer('duration_ms').notNull(), { rules: { minValue: { value: '0', exclusive: false } } }),
    traceId: traceIdColumn(),
    spanId: spanIdColumn(),
  },
});
