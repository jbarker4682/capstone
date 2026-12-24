import { LOCAL_USER_ID } from 'platform-shared-iam-data';
import { ConversationNotFoundError, getConversation, recordTurn } from '../../src/index.ts';
import { as, chatTestTenant, newTurn, type ChatTestTenant } from './chat-test-tenant.ts';

let chat: ChatTestTenant;

beforeAll(async () => {
  chat = await chatTestTenant();
});

afterAll(() => chat.close());

test('a whole turn goes in, and reads back with its results', async () => {
  const turn = newTurn();
  await as(chat.chatApp, LOCAL_USER_ID, (tx) => recordTurn(tx, turn));
  const read = await as(chat.chatApp, LOCAL_USER_ID, (tx) => getConversation(tx, turn.conversation.id));
  expect(read.conversation.title).toBe(turn.conversation.title);
  expect(read.turns.map((item) => item.id)).toEqual([turn.turn.id]);
  expect(read.turns[0]?.results.map((item) => item.resultId)).toEqual(turn.turnResults.map((item) => item.resultId));
});

test('a row the database refuses rolls the whole turn back, its new conversation included', async () => {
  const turn = newTurn();
  const [step] = turn.agentSteps;
  if (step === undefined) {throw new Error('the fixture has no step');}
  // A second step with the first one's id passes the bundle check but fails the primary key, after the conversation,
  // the turn, and the first step went in
  turn.agentSteps.push({ ...step, stepNumber: 2 });
  await expect(as(chat.chatApp, LOCAL_USER_ID, (tx) => recordTurn(tx, turn))).rejects.toThrow();
  const read = as(chat.chatApp, LOCAL_USER_ID, (tx) => getConversation(tx, turn.conversation.id));
  await expect(read).rejects.toBeInstanceOf(ConversationNotFoundError);
});
