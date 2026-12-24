import { getTableName, is, sql } from 'drizzle-orm';
import { PgTable } from 'drizzle-orm/pg-core';
import { insertRow, LOCAL_USER_ID } from 'platform-shared-iam-data';
import { isChangeTable } from 'platform-shared-iam-data/schema';
import { run } from 'platform-shared-postgres';
import { z } from 'zod';
import {
  agentSteps,
  CHAT_WRITER,
  ConversationNotFoundError,
  conversations,
  getConversation,
  listConversations,
  recordTurn,
  softDeleteConversation,
  toolCalls,
  turnEvents,
  turnResults,
  turns,
} from '../../src/index.ts';
import * as schema from '../../src/schema/index.ts';
import { as, chatTestTenant, newTurn, recordEvent, turnEvent, type ChatTestTenant } from './chat-test-tenant.ts';
import { refusalCode } from './refusal.ts';

let chat: ChatTestTenant;
let mine: ReturnType<typeof newTurn>;

const countRow = z.object({ n: z.number() });

/** Rows of `table` owned by `userId`, read through audit_rdr_grp, which sees every user's rows. */
async function ownedBy(table: PgTable, userId: string): Promise<number> {
  const [row] = await run(chat.auditor, sql`SELECT count(*)::integer AS n FROM ${table} WHERE owner_user_id = ${userId}::uuid`, (raw) =>
    countRow.parse(raw),
  );
  return row?.n ?? 0;
}

/** The events of the user's turn that `userId` can read as the chat writer. */
async function eventsSeenBy(userId: string): Promise<number> {
  const [row] = await as(chat.chatApp, userId, (tx) =>
    run(tx, sql`SELECT count(*)::integer AS n FROM ${turnEvents} WHERE ${turnEvents.turnId} = ${mine.turn.id}::uuid`, (raw) => countRow.parse(raw)),
  );
  return row?.n ?? 0;
}

beforeAll(async () => {
  chat = await chatTestTenant();
  mine = newTurn();
  await as(chat.chatApp, LOCAL_USER_ID, (tx) => recordTurn(tx, mine));
  await as(chat.chatApp, LOCAL_USER_ID, recordEvent(turnEvent(mine.turn.id)));
});

afterAll(() => chat.close());

describe('another owner sees and changes none of a user conversations', () => {
  it('lists none of them', async () => {
    const listed = await as(chat.chatApp, chat.otherUser, (tx) => listConversations(tx));
    expect(listed.map((row) => row.id)).not.toContain(mine.conversation.id);
  });

  it('reads none of them', async () => {
    const read = as(chat.chatApp, chat.otherUser, (tx) => getConversation(tx, mine.conversation.id));
    await expect(read).rejects.toBeInstanceOf(ConversationNotFoundError);
  });

  it('reads none of what the user did with their Forms', async () => {
    expect([await eventsSeenBy(LOCAL_USER_ID), await eventsSeenBy(chat.otherUser)]).toEqual([1, 0]);
  });

  it('soft-deletes none of them, and the conversation stays live for its owner', async () => {
    const deleted = as(chat.chatApp, chat.otherUser, (tx) => softDeleteConversation(tx, mine.conversation.id));
    await expect(deleted).rejects.toBeInstanceOf(ConversationNotFoundError);
    const listed = await as(chat.chatApp, LOCAL_USER_ID, (tx) => listConversations(tx));
    expect(listed.map((row) => row.id)).toContain(mine.conversation.id);
  });
});

describe('a row naming another owner is refused on every chat table, and nothing is saved', () => {
  // Each row is valid except for its owner: a child of the user's own turn, so only the owner check can refuse it
  const planted = (): [string, PgTable, Record<string, unknown>][] => {
    const next = newTurn();
    const [step] = mine.agentSteps;
    const [call] = next.toolCalls;
    const [result] = next.turnResults;
    if (step === undefined || call === undefined || result === undefined) {throw new Error('the fixture has no step, call, or result');}
    const rows: [PgTable, Record<string, unknown>][] = [
      [conversations, next.conversation],
      [turns, { ...next.turn, conversationId: mine.conversation.id }],
      [agentSteps, { ...step, id: next.turn.id, turnId: mine.turn.id, stepNumber: 2 }],
      [toolCalls, { ...call, agentStepId: step.id, turnId: mine.turn.id }],
      [turnResults, { ...result, turnId: mine.turn.id, resultId: 'planted', reason: 'answer' }],
      [turnEvents, { ...turnEvent(mine.turn.id), componentId: 'planted' }],
    ];
    return rows.map(([table, row]) => [getTableName(table), table, row]);
  };

  it('on each record table, which every exported record table is', async () => {
    const rows = planted();
    const exported: Record<string, unknown> = schema;
    const recordTables = Object.values(exported).filter((value): value is PgTable => is(value, PgTable) && !isChangeTable(value));
    expect(rows.map(([name]) => name).sort()).toEqual(recordTables.map((table) => getTableName(table)).sort());
    for (const [name, table, row] of rows) {
      const before = await ownedBy(table, chat.otherUser);
      const code = await refusalCode(as(chat.chatApp, LOCAL_USER_ID, (tx) => insertRow(tx, table, { ...row, ownerUserId: chat.otherUser })));
      expect([name, code, await ownedBy(table, chat.otherUser)]).toEqual([name, '42501', before]);
    }
  });
});

describe(`${CHAT_WRITER} cannot change or delete an append-only record`, () => {
  it.each([
    ['UPDATE', getTableName(turns), sql`UPDATE ${turns} SET prompt = 'changed'`],
    ['DELETE', getTableName(turns), sql`DELETE FROM ${turns}`],
    ['UPDATE', getTableName(turnEvents), sql`UPDATE ${turnEvents} SET kind = 'cancelled'`],
    ['DELETE', getTableName(turnEvents), sql`DELETE FROM ${turnEvents}`],
  ])('%s on chat.%s', async (_what, _table, statement) => {
    expect(await refusalCode(as(chat.chatApp, LOCAL_USER_ID, (tx) => run(tx, statement, (row) => row)))).toBe('42501');
  });
});
