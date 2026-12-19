import { sql } from 'drizzle-orm';
import { run, type Queryable } from 'platform-shared-postgres';
import { z } from 'zod';
import { conversations, toolCalls, turnEvents, turns } from '../schema/index.ts';
import { dateTime, iso } from './conversation-summary.ts';
import { turnEventRow, type TurnEventRow } from './get-conversation.ts';

const turnRow = z.object({ prompt: z.string(), createdAt: dateTime, presentationPlan: z.unknown(), messages: z.array(z.unknown()) });

const toolCallRow = z.object({ toolName: z.string(), arguments: z.unknown(), resultId: z.string() });

/** What an answered turn showed and how its data was read: its plan, its messages, and its tool calls with results. */
export interface TurnSource {
  readonly prompt: string;
  /** When the turn was recorded, ISO with an offset. */
  readonly createdAt: string;
  /** The validated presentation plan the turn stored; the caller checks it against its own schema. */
  readonly presentationPlan: unknown;
  readonly messages: readonly unknown[];
  /** The calls that produced a result, in the order they ran. */
  readonly toolCalls: readonly z.infer<typeof toolCallRow>[];
  /** What the user did with the turn's Forms, oldest first, so a rebuilt answer shows each as it was left. */
  readonly events: readonly TurnEventRow[];
}

/**
 * An answered turn in one of the acting user's live conversations, for replaying its reads (a user action, a
 * Refresh); undefined for an unknown or another user's turn (row-level security hides it), a turn that was not
 * answered, or one in a soft-deleted conversation, so a caller cannot tell them apart.
 */
export async function turnSource(tx: Queryable, turnId: string): Promise<TurnSource | undefined> {
  if (!z.uuid().safeParse(turnId).success) {return undefined;}
  const [turn] = await run(
    tx,
    sql`SELECT ${turns.prompt} AS "prompt", ${iso(turns.createdAt)} AS "createdAt",
        ${turns.presentationPlan} AS "presentationPlan", ${turns.messages} AS "messages"
      FROM ${turns} JOIN ${conversations} ON ${conversations.id} = ${turns.conversationId}
      WHERE ${turns.id} = ${turnId}::uuid AND ${turns.status} = 'answered' AND ${conversations.deletedAt} IS NULL`,
    (row) => turnRow.parse(row),
  );
  if (turn === undefined) {return undefined;}
  const calls = await run(
    tx,
    sql`SELECT ${toolCalls.toolName} AS "toolName", ${toolCalls.arguments} AS "arguments", ${toolCalls.resultId} AS "resultId"
      FROM ${toolCalls}
      WHERE ${toolCalls.turnId} = ${turnId}::uuid AND ${toolCalls.outcome} = 'ok' AND ${toolCalls.resultId} IS NOT NULL
      ORDER BY ${toolCalls.createdAt}, ${toolCalls.id}`,
    (row) => toolCallRow.parse(row),
  );
  const events = await run(
    tx,
    sql`SELECT ${turnEvents.componentId} AS "componentId", ${turnEvents.kind} AS "kind", ${turnEvents.actionName} AS "actionName",
        ${turnEvents.payload} AS "payload", ${iso(turnEvents.createdAt)} AS "createdAt"
      FROM ${turnEvents}
      WHERE ${turnEvents.turnId} = ${turnId}::uuid
      ORDER BY ${turnEvents.createdAt}, ${turnEvents.id}`,
    (row) => turnEventRow.parse(row),
  );
  return { prompt: turn.prompt, createdAt: turn.createdAt, presentationPlan: turn.presentationPlan, messages: turn.messages, toolCalls: calls, events };
}
