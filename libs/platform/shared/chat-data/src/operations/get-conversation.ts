import { sql } from 'drizzle-orm';
import { run, type Queryable } from 'platform-shared-postgres';
import { z } from 'zod';
import { conversations, turnEvents, turnResults, turns } from '../schema/index.ts';
import { turnEventKind } from '../schema/turn-events.ts';
import { dateTime, iso, summaries, summaryRow, type ConversationRow } from './conversation-summary.ts';
import { ConversationNotFoundError } from './errors.ts';

const resultRow = z.object({ resultId: z.string(), toolResult: z.unknown(), fingerprint: z.string(), asOf: dateTime });
/** What the user did with one Form of a turn, as the history reads return it. */
export const turnEventRow = z.object({ componentId: z.string(), kind: turnEventKind, actionName: z.string(), payload: z.unknown(), createdAt: dateTime });
export type TurnEventRow = z.infer<typeof turnEventRow>;

const turnRow = z.object({
  id: z.uuid(),
  prompt: z.string(),
  status: z.enum(['answered', 'refused', 'failed', 'timed_out', 'aborted']),
  reason: z.string().nullable(),
  sectionTitle: z.string().nullable(),
  presentationPlan: z.unknown(),
  messages: z.array(z.unknown()),
  traceId: z.string(),
  createdAt: dateTime,
  results: z.array(resultRow),
  events: z.array(turnEventRow),
});
export type TurnRow = z.infer<typeof turnRow>;

/**
 * One conversation and its turns, oldest first, each with its result snapshots and what the user did with its Forms.
 * An unknown, another user's, or a soft-deleted conversation throws `ConversationNotFoundError`.
 */
export async function getConversation(tx: Queryable, id: string): Promise<{ conversation: ConversationRow; turns: TurnRow[] }> {
  if (!z.uuid().safeParse(id).success) {throw new ConversationNotFoundError();}
  const [conversation] = await run(tx, summaries(sql`${conversations.id} = ${id}::uuid`), (row) => summaryRow.parse(row));
  if (conversation === undefined) {throw new ConversationNotFoundError();}
  const results = sql`COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'resultId', ${turnResults.resultId}, 'toolResult', ${turnResults.toolResult}, 'fingerprint', ${turnResults.fingerprint},
      'asOf', ${iso(turnResults.asOf)}) ORDER BY ${turnResults.createdAt}, ${turnResults.id})
    FROM ${turnResults} WHERE ${turnResults.turnId} = ${turns.id}), '[]'::jsonb)`;
  const events = sql`COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'componentId', ${turnEvents.componentId}, 'kind', ${turnEvents.kind}, 'actionName', ${turnEvents.actionName},
      'payload', ${turnEvents.payload}, 'createdAt', ${iso(turnEvents.createdAt)}) ORDER BY ${turnEvents.createdAt}, ${turnEvents.id})
    FROM ${turnEvents} WHERE ${turnEvents.turnId} = ${turns.id}), '[]'::jsonb)`;
  const rows = await run(
    tx,
    sql`SELECT ${turns.id} AS "id", ${turns.prompt} AS "prompt", ${turns.status} AS "status", ${turns.reason} AS "reason",
        ${turns.sectionTitle} AS "sectionTitle", ${turns.presentationPlan} AS "presentationPlan", ${turns.messages} AS "messages",
        ${turns.traceId} AS "traceId", ${iso(turns.createdAt)} AS "createdAt", ${results} AS "results", ${events} AS "events"
      FROM ${turns} WHERE ${turns.conversationId} = ${id}::uuid
      ORDER BY ${turns.createdAt}, ${turns.id}`,
    (row) => turnRow.parse(row),
  );
  return { conversation, turns: rows };
}
