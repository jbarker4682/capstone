import { generate, randomSource } from 'tools-test-isolated/generate';
import { auditAction, historyEvent, type HistoryEvent } from '../../index.ts';

const SEEDS: readonly number[] = Array.from({ length: 10 }, (_, index) => index + 1);

const eventFor = (seed: number): HistoryEvent => historyEvent.parse(generate(historyEvent, { seed }));

for (const seed of SEEDS) {
  describe(`history events (seed ${seed})`, () => {
    it('takes an event that fits the contract, values as given', () => {
      const event = eventFor(seed);
      expect(historyEvent.parse(event)).toEqual(event);
    });

    it('takes each change kind, and a change with nothing before it', () => {
      const random = randomSource(seed);
      const event = eventFor(seed);
      for (const kind of auditAction.options) expect(historyEvent.safeParse({ ...event, kind }).success).toBe(true);
      const created = { column: random.key(), before: null, after: random.word() };
      expect(historyEvent.safeParse({ ...event, kind: 'created', changes: [created] }).success).toBe(true);
    });

    it('refuses an unknown kind, a missing handle, and a time without an offset', () => {
      const random = randomSource(seed);
      const event = eventFor(seed);
      expect(historyEvent.safeParse({ ...event, kind: `${random.pick(auditAction.options)}${random.key()}` }).success).toBe(false);
      const { ref: _ref, ...withoutRef } = event;
      expect(historyEvent.safeParse(withoutRef).success).toBe(false);
      // The first 19 characters of an ISO time are its date and time, before any fraction or offset
      expect(historyEvent.safeParse({ ...event, at: random.timestamp().slice(0, 19) }).success).toBe(false);
    });

    it('refuses a change without a column', () => {
      const random = randomSource(seed);
      const event = eventFor(seed);
      expect(historyEvent.safeParse({ ...event, changes: [{ before: random.word(), after: random.word() }] }).success).toBe(false);
    });
  });
}
