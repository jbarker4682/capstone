import { sql } from 'drizzle-orm';
import { userProfiles } from 'platform-shared-iam-data';
import { auditDomain, type AuditQuery } from 'platform-shared-iam-data/schema';
import { run, type Queryable } from 'platform-shared-postgres';
import type { AuditEvent } from 'runtime-agnostic-shared-data-contracts';
import { z } from 'zod';
import * as schema from './schema/index.ts';

/** What a chat audit trail is for: any audit query, or one conversation with its turns and their records. */
export type ChatAuditQuery = AuditQuery | { readonly conversationId: string };

const byConversation = z.strictObject({ conversationId: z.uuid() });
const ownerRow = z.object({ owner: z.uuid() });

// The tables whose rows belong to a turn, by the turn_id each row stores
const TURN_CHILDREN: ReadonlySet<string> = new Set(['agent_steps', 'tool_calls', 'turn_results', 'turn_events']);

function belongsTo(conversationId: string, turnIds: ReadonlySet<string>, event: AuditEvent): boolean {
  if (event.table === 'conversations') {return event.recordId === conversationId;}
  if (event.table === 'turns') {return event.values['conversation_id'] === conversationId;}
  const turnId = event.values['turn_id'];
  return TURN_CHILDREN.has(event.table) && typeof turnId === 'string' && turnIds.has(turnId);
}

/**
 * chat's part of an audit trail (data-model.md section 3): the conversations' change rows and every append-only
 * record, by record id, user, or trace, through the shared reader, as fin's is. For one conversation, its owner's
 * trail keeps only that conversation's events and its turns' records: every chat row is written in its owner's
 * request context, so the owner's trail holds them all. Run as `audit_rdr_grp`, which reads every user's rows.
 */
export async function auditChat(tx: Queryable, query: unknown): Promise<AuditEvent[]> {
  const source = { tables: schema, profiles: userProfiles };
  const parsed = byConversation.safeParse(query);
  if (!parsed.success) {return auditDomain(tx, source, query);}
  const { conversationId } = parsed.data;
  const [found] = await run(
    tx,
    sql`SELECT ${schema.conversations.ownerUserId}::text AS "owner" FROM ${schema.conversations} WHERE ${schema.conversations.id} = ${conversationId}::uuid`,
    (row) => ownerRow.parse(row),
  );
  if (found === undefined) {return [];}
  const events = await auditDomain(tx, source, { userId: found.owner });
  const turnIds = new Set(
    events.filter((event) => event.table === 'turns' && event.values['conversation_id'] === conversationId).map((event) => event.recordId),
  );
  return events.filter((event) => belongsTo(conversationId, turnIds, event));
}
