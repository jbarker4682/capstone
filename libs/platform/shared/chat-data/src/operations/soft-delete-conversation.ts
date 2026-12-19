import { sql } from 'drizzle-orm';
import { run, type Queryable } from 'platform-shared-postgres';
import { z } from 'zod';
import { conversations } from '../schema/index.ts';
import { ConversationNotFoundError } from './errors.ts';

/** Soft-deletes a live conversation of the acting user; its change table records it (the record_change trigger). */
export async function softDeleteConversation(tx: Queryable, id: string): Promise<void> {
  if (!z.uuid().safeParse(id).success) {throw new ConversationNotFoundError();}
  const changed = await run(
    tx,
    sql`UPDATE ${conversations} SET ${sql.identifier('deleted_at')} = now()
      WHERE ${conversations.id} = ${id}::uuid AND ${conversations.deletedAt} IS NULL RETURNING ${conversations.id}::text AS "id"`,
    (row) => z.object({ id: z.string() }).parse(row),
  );
  if (changed.length === 0) {throw new ConversationNotFoundError();}
}
