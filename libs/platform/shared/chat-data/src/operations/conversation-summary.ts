import { sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { conversations, turns } from '../schema/index.ts';

export const dateTime = z.iso.datetime({ offset: true });

export const summaryRow = z.object({ id: z.uuid(), title: z.string(), createdAt: dateTime, lastActivityAt: dateTime });
export type ConversationRow = z.infer<typeof summaryRow>;

// Timestamps as ISO text with an offset, the way the audit export reads them
export const iso = (column: unknown) => sql`to_jsonb(${column}) #>> '{}'`;

/** The live conversations that match `where`, each with its last activity: its newest turn, else its creation. */
export function summaries(where: SQL): SQL {
  const lastActivity = sql`COALESCE(MAX(${turns.createdAt}), ${conversations.createdAt})`;
  return sql`SELECT ${conversations.id} AS "id", ${conversations.title} AS "title",
      ${iso(conversations.createdAt)} AS "createdAt", ${iso(lastActivity)} AS "lastActivityAt"
    FROM ${conversations} LEFT JOIN ${turns} ON ${turns.conversationId} = ${conversations.id}
    WHERE ${conversations.deletedAt} IS NULL AND ${where}
    GROUP BY ${conversations.id}
    ORDER BY ${lastActivity} DESC, ${conversations.createdAt} DESC, ${conversations.id}`;
}
