import { sql } from 'drizzle-orm';
import { LOCAL_USER_ID } from 'platform-shared-iam-data';
import { run } from 'platform-shared-postgres';
import { z } from 'zod';
import { conversationChanges, recordTurn, softDeleteConversation } from '../../src/index.ts';
import { as, chatTestTenant, newTurn, traceId, type ChatTestTenant } from './chat-test-tenant.ts';

let chat: ChatTestTenant;

beforeAll(async () => {
  chat = await chatTestTenant();
});

afterAll(() => chat.close());

const changeRow = z.object({ kind: z.string(), trace: z.string() });

test('creating and soft-deleting a conversation each write a change row with the request trace', async () => {
  const created = traceId();
  const deleted = traceId();
  const turn = newTurn(created);
  await as(chat.chatApp, LOCAL_USER_ID, (tx) => recordTurn(tx, turn), created);
  await as(chat.chatApp, LOCAL_USER_ID, (tx) => softDeleteConversation(tx, turn.conversation.id), deleted);
  const rows = await run(
    chat.auditor,
    sql`SELECT ${conversationChanges.kind} AS kind, ${conversationChanges.traceId} AS trace FROM ${conversationChanges}
      WHERE ${conversationChanges.recordId} = ${turn.conversation.id}::uuid ORDER BY ${conversationChanges.id}`,
    (row) => changeRow.parse(row),
  );
  expect(rows).toEqual([
    { kind: 'created', trace: created },
    { kind: 'soft_deleted', trace: deleted },
  ]);
});
