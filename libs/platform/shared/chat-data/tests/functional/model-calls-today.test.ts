import { randomUUID } from 'node:crypto';
import { LOCAL_USER_ID } from 'platform-shared-iam-data';
import { modelCallsToday, recordTurn } from '../../src/index.ts';
import { as, chatTestTenant, newTurn, type ChatTestTenant } from './chat-test-tenant.ts';

let chat: ChatTestTenant;

beforeAll(async () => {
  chat = await chatTestTenant();
});

afterAll(() => chat.close());

const TIME_ZONE = 'America/New_York';
const DAY_MS = 24 * 60 * 60 * 1000;

// A turn with `steps` model calls: the fixture's first step and copies of it with their own ids and numbers
function turnWithSteps(steps: number) {
  const turn = newTurn();
  const [first] = turn.agentSteps;
  if (first === undefined) {throw new Error('the fixture has no step');}
  for (let n = 2; n <= steps; n += 1) {turn.agentSteps.push({ ...first, id: randomUUID(), stepNumber: n });}
  return turn;
}

test("each user counts only their own model calls of the day, and none from a later day's start", async () => {
  // The count's day is taken from a moment before the rows go in, so its start is never after them, whatever the hour
  const before = new Date();
  const mine = turnWithSteps(2);
  const theirs = turnWithSteps(1);
  await as(chat.chatApp, LOCAL_USER_ID, (tx) => recordTurn(tx, mine));
  await as(chat.chatApp, chat.otherUser, (tx) => recordTurn(tx, theirs));

  const count = (userId: string, now: Date) => as(chat.chatApp, userId, (tx) => modelCallsToday(tx, { now, timeZone: TIME_ZONE }));
  expect([await count(LOCAL_USER_ID, before), await count(chat.otherUser, before)]).toEqual([mine.agentSteps.length, theirs.agentSteps.length]);

  const later = new Date(before.getTime() + 2 * DAY_MS);
  expect([await count(LOCAL_USER_ID, later), await count(chat.otherUser, later)]).toEqual([0, 0]);
});
