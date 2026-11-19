import { LOCAL_USER_ID } from 'platform-shared-iam-data';
import { getConversation, recordTurn } from '../../src/index.ts';
import { as, chatTestTenant, newTurn, recordEvent, turnEvent, type ChatTestTenant } from './chat-test-tenant.ts';
import { refusalCode } from './refusal.ts';

// T040 (#225, ADR 0069): what the user did with each Form of a turn, as the history read returns it, once per Form

let chat: ChatTestTenant;
let recorded: ReturnType<typeof newTurn>;
let event: ReturnType<typeof turnEvent>;

const eventsOfTurn = async () => {
  const read = await as(chat.chatApp, LOCAL_USER_ID, (tx) => getConversation(tx, recorded.conversation.id));
  return read.turns.find((turn) => turn.id === recorded.turn.id)?.events;
};

beforeAll(async () => {
  chat = await chatTestTenant();
  recorded = newTurn();
  event = turnEvent(recorded.turn.id, recorded.turn.traceId);
  await as(chat.chatApp, LOCAL_USER_ID, (tx) => recordTurn(tx, recorded), recorded.turn.traceId);
  await as(chat.chatApp, LOCAL_USER_ID, recordEvent(event), recorded.turn.traceId);
});

afterAll(() => chat.close());

test("the history read returns each turn's events, with the values as sent", async () => {
  expect(await eventsOfTurn()).toEqual([
    { componentId: event.componentId, kind: event.kind, actionName: event.actionName, payload: event.payload, createdAt: expect.any(String) },
  ]);
});

test('a second event for the same Form of a turn is refused by the unique key, and the first stays', async () => {
  const cancel = { ...turnEvent(recorded.turn.id, recorded.turn.traceId), componentId: event.componentId, kind: 'cancelled', payload: null };
  expect(await refusalCode(as(chat.chatApp, LOCAL_USER_ID, recordEvent(cancel)))).toBe('23505');
  expect((await eventsOfTurn())?.map((row) => row.kind)).toEqual([event.kind]);
});
