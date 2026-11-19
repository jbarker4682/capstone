import { users } from 'platform-shared-iam-data';
import { column, integer, jsonb, table, text, uuid } from 'platform-shared-iam-data/schema';
import { agentSteps } from './agent-steps.ts';
import { CHAT_GRANTS, spanIdColumn, traceIdColumn } from './columns.ts';
import { chat } from './domain.ts';
import { turns } from './turns.ts';

/** One MCP tool call a step asked for, and its outcome; errors keep a safe code only (data-model.md "chat.tool_calls"). */
export const toolCalls = table(chat, 'tool_calls', {
  kind: 'user-data',
  owner: () => users.id,
  appendOnly: true,
  grants: CHAT_GRANTS,
  indexes: [['turnId'], ['agentStepId'], ['traceId']],
  columns: {
    id: uuid('id').primaryKey().defaultRandom(),
    agentStepId: uuid('agent_step_id')
      .notNull()
      .references(() => agentSteps.id, { onDelete: 'restrict' }),
    turnId: uuid('turn_id')
      .notNull()
      .references(() => turns.id, { onDelete: 'restrict' }),
    toolName: text('tool_name').notNull(),
    arguments: jsonb('arguments').notNull(),
    outcome: column(text('outcome').notNull(), { rules: { oneOf: ['ok', 'refused', 'error'] } }),
    resultId: text('result_id'),
    errorCode: text('error_code'),
    durationMs: column(integer('duration_ms').notNull(), { rules: { minValue: { value: '0', exclusive: false } } }),
    traceId: traceIdColumn(),
    spanId: spanIdColumn(),
  },
});
