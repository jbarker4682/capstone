import { sql } from 'drizzle-orm';
import { run, type Queryable } from 'platform-shared-postgres';
import { summaries, summaryRow, type ConversationRow } from './conversation-summary.ts';

/** The acting user's conversations, most recent activity first; row-level security keeps them to that user. */
export function listConversations(tx: Queryable): Promise<ConversationRow[]> {
  return run(tx, summaries(sql`TRUE`), (row) => summaryRow.parse(row));
}
