import { LOCAL_USER_ID } from 'platform-shared-iam-data';
import type { HistoryEvent } from 'runtime-agnostic-shared-data-contracts';
import { addExpense, changesSince, recordHistory, softDeleteExpense, updateExpense } from '../../src/index.ts';
import { as, finTestTenant, type FinTestTenant } from './fin-test-tenant.ts';

const options = { timeZone: 'America/New_York', now: new Date('2026-11-04T15:00:00Z') };
const lunch = { spentOn: '2026-11-03', description: 'Team lunch', categoryId: 'Food', amount: '12.50' };

let fin: FinTestTenant;

const history = (ref: string, userId = LOCAL_USER_ID) => as(fin.reader, userId, (tx) => recordHistory(tx, { dataset: 'expenses', ref }));
const since = (at: string, userId = LOCAL_USER_ID) => as(fin.reader, userId, (tx) => changesSince(tx, { dataset: 'expenses', since: at }));
const summary = (events: HistoryEvent[]) => events.map((event) => [event.kind, event.by, event.changes]);

let ref: string;
let otherRef: string;
let events: HistoryEvent[];

beforeAll(async () => {
  fin = await finTestTenant();
  ({ ref } = await as(fin.writer, LOCAL_USER_ID, (tx) => addExpense(tx, lunch, options)));
  await as(fin.writer, LOCAL_USER_ID, (tx) => updateExpense(tx, ref, { categoryId: 'Transport' }, options));
  await as(fin.writer, LOCAL_USER_ID, (tx) => updateExpense(tx, ref, { amount: '14.00' }, options));
  await as(fin.writer, LOCAL_USER_ID, (tx) => softDeleteExpense(tx, ref));
  ({ ref: otherRef } = await as(fin.writer, fin.otherUser, (tx) => addExpense(tx, lunch, options)));
  events = await history(ref);
});

afterAll(() => fin.close());

test('an add, two updates, and a soft delete give four events in time order with the changed values', () => {
  expect(summary(events)).toEqual([
    [
      'created',
      'Local developer',
      [
        { column: 'spentOn', before: null, after: '2026-11-03' },
        { column: 'description', before: null, after: 'Team lunch' },
        { column: 'categoryId', before: null, after: 'Food' },
        { column: 'amount', before: null, after: '12.50' },
      ],
    ],
    ['updated', 'Local developer', [{ column: 'categoryId', before: 'Food', after: 'Transport' }]],
    ['updated', 'Local developer', [{ column: 'amount', before: '12.50', after: '14.00' }]],
    ['soft_deleted', 'Local developer', []],
  ]);
  for (const event of events) {expect(event.ref).toBe(ref);}
  const times = events.map((event) => Date.parse(event.at));
  expect([...times].sort((a, b) => a - b)).toEqual(times);
});

test('changes since the first update are the later two', async () => {
  const first = events[1];
  if (first === undefined) {throw new Error('expected the first update');}
  expect(summary(await since(first.at)).map(([kind]) => kind)).toEqual(['updated', 'soft_deleted']);
});

test("an event's by is the acting user's name, not the name of whoever created that user's profile", async () => {
  // The second user's profile was created by the migration user; their expense was created by the second user
  const other = await history(otherRef, fin.otherUser);
  expect(other.map((event) => [event.kind, event.by])).toEqual([['created', 'Second user']]);
});

test("another user's history is not visible", async () => {
  expect(await history(otherRef)).toEqual([]);
  expect(await history(ref, fin.otherUser)).toEqual([]);
  const all = await since('2000-01-01T00:00:00Z');
  expect(all.map((event) => event.ref)).not.toContain(otherRef);
  expect((await since('2000-01-01T00:00:00Z', fin.otherUser)).map((event) => event.ref)).toEqual([otherRef]);
});
