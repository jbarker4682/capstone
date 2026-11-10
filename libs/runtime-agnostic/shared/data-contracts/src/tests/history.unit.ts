import { historyEvent } from '../index.ts';

const event = {
  at: '2026-11-04T13:15:00.123456+00:00',
  kind: 'updated',
  by: 'Local developer',
  ref: 'NDI',
  changes: [
    { column: 'categoryId', before: 'Food', after: 'Transport' },
    { column: 'amount', before: '0.10', after: '0.20' },
  ],
};

describe('history events', () => {
  it('accepts an event with resolved values', () => {
    expect(historyEvent.parse(event)).toEqual(event);
  });

  it('accepts a created event with nothing before', () => {
    expect(historyEvent.safeParse({ ...event, kind: 'created', changes: [{ column: 'amount', before: null, after: '0.10' }] }).success).toBe(true);
  });

  it('rejects an unknown kind, a missing handle, and a time without an offset', () => {
    expect(historyEvent.safeParse({ ...event, kind: 'deleted' }).success).toBe(false);
    const { ref: _ref, ...withoutRef } = event;
    expect(historyEvent.safeParse(withoutRef).success).toBe(false);
    expect(historyEvent.safeParse({ ...event, at: '2026-11-04T13:15:00' }).success).toBe(false);
  });

  it('rejects a change without a column', () => {
    expect(historyEvent.safeParse({ ...event, changes: [{ before: 'Food', after: 'Transport' }] }).success).toBe(false);
  });
});
