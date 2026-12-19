import { randomUUID } from 'node:crypto';
import { LOCAL_USER_ID } from 'platform-shared-iam-data';
import { getConversation, recordTurn, softDeleteConversation, turnSource } from '../../src/index.ts';
import { as, chatTestTenant, newTurn, recordEvent, turnEvent, type ChatTestTenant } from './chat-test-tenant.ts';

let chat: ChatTestTenant;

beforeAll(async () => {
  chat = await chatTestTenant();
});

afterAll(() => chat.close());

test("an owner's answered turn reads back with its prompt, time, plan, messages, and the tool calls that produced results", async () => {
  const turn = newTurn();
  const [call] = turn.toolCalls;
  if (call === undefined) {throw new Error('the fixture has no tool call');}
  // A refused call produced nothing to replay, so it is left out
  const refused = { ...call, id: randomUUID(), outcome: 'refused', resultId: null, errorCode: 'malformed-query' };
  await as(chat.chatApp, LOCAL_USER_ID, (tx) => recordTurn(tx, { ...turn, toolCalls: [...turn.toolCalls, refused] }));
  const source = await as(chat.chatApp, LOCAL_USER_ID, (tx) => turnSource(tx, turn.turn.id));
  // The recorded time as the conversation read gives it, the database's own
  const saved = await as(chat.chatApp, LOCAL_USER_ID, (tx) => getConversation(tx, turn.conversation.id));
  expect(source).toEqual({
    prompt: turn.turn.prompt,
    createdAt: saved.turns.find((row) => row.id === turn.turn.id)?.createdAt,
    presentationPlan: turn.turn.presentationPlan,
    messages: turn.turn.messages,
    toolCalls: [{ toolName: call.toolName, arguments: call.arguments, resultId: call.resultId }],
    events: [],
  });
});

test('a turn reads back with what the user did with its Forms, as the conversation read gives it', async () => {
  const turn = newTurn();
  await as(chat.chatApp, LOCAL_USER_ID, (tx) => recordTurn(tx, turn));
  await as(chat.chatApp, LOCAL_USER_ID, recordEvent(turnEvent(turn.turn.id)));
  const source = await as(chat.chatApp, LOCAL_USER_ID, (tx) => turnSource(tx, turn.turn.id));
  const saved = await as(chat.chatApp, LOCAL_USER_ID, (tx) => getConversation(tx, turn.conversation.id));
  const events = saved.turns.find((row) => row.id === turn.turn.id)?.events;
  expect(events).toHaveLength(1);
  expect(source?.events).toEqual(events);
});

test("another user's turn, an unknown id, and a malformed id read as none", async () => {
  const turn = newTurn();
  await as(chat.chatApp, LOCAL_USER_ID, (tx) => recordTurn(tx, turn));
  const cases: [user: string, id: string][] = [
    [chat.otherUser, turn.turn.id],
    [LOCAL_USER_ID, randomUUID()],
    [LOCAL_USER_ID, 'not-a-uuid'],
  ];
  for (const [user, id] of cases) {
    await expect(as(chat.chatApp, user, (tx) => turnSource(tx, id))).resolves.toBeUndefined();
  }
});

test("a soft-deleted conversation's turn reads as none", async () => {
  const turn = newTurn();
  await as(chat.chatApp, LOCAL_USER_ID, async (tx) => {
    await recordTurn(tx, turn);
    await softDeleteConversation(tx, turn.conversation.id);
  });
  await expect(as(chat.chatApp, LOCAL_USER_ID, (tx) => turnSource(tx, turn.turn.id))).resolves.toBeUndefined();
});
