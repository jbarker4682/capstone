import { users } from 'platform-shared-iam-data';
import { column, jsonb, table, text, uuid } from 'platform-shared-iam-data/schema';
import { z } from 'zod';
import { CHAT_GRANTS, spanIdColumn, traceIdColumn } from './columns.ts';
import { chat } from './domain.ts';
import { turns } from './turns.ts';

/** What the user did with a Form: sent it, or cancelled it. */
export const turnEventKind = z.enum(['submitted', 'cancelled']);
export type TurnEventKind = z.infer<typeof turnEventKind>;

/**
 * What the user did with one Form of a turn (data-model.md "chat.turn_events", ADR 0069): submitted, with the values
 * as sent, or cancelled. One per Form, never changed; the chat service writes it in the unit of work that runs the
 * Form's action, as the chat writer group (ADR 0070).
 */
export const turnEvents = table(chat, 'turn_events', {
  kind: 'user-data',
  owner: () => users.id,
  appendOnly: true,
  grants: CHAT_GRANTS,
  // The unique key starts with turn_id, so it also serves a turn's events
  indexes: [['traceId']],
  unique: [['turnId', 'componentId']],
  columns: {
    id: uuid('id').primaryKey().defaultRandom(),
    turnId: uuid('turn_id')
      .notNull()
      .references(() => turns.id, { onDelete: 'restrict' }),
    componentId: text('component_id').notNull(),
    kind: column(text('kind').notNull(), { rules: { oneOf: turnEventKind.options } }),
    actionName: text('action_name').notNull(),
    // The values as the user sent them, on a submit; null on a cancel
    payload: column(jsonb('payload'), { meta: { pii: 'possible' } }),
    traceId: traceIdColumn(),
    spanId: spanIdColumn(),
  },
  // Server code writes it, never a user's Form, so the action takes no rules
  actions: [{ name: 'recordTurnEvent', kind: 'system-create' }],
});
