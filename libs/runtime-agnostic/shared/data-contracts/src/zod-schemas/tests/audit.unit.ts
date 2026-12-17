import { generate, randomSource } from 'tools-test-isolated/generate';
import { auditAction, auditEvent, type AuditEvent } from '../../index.ts';

const SEEDS: readonly number[] = Array.from({ length: 10 }, (_, index) => index + 1);

const eventFor = (seed: number): AuditEvent => auditEvent.parse(generate(auditEvent, { seed }));

for (const seed of SEEDS) {
  describe(`audit events (seed ${seed})`, () => {
    it('takes an event that fits the contract, values as given', () => {
      const event = eventFor(seed);
      expect(auditEvent.parse(event)).toEqual(event);
    });

    it('refuses a number anywhere in the values, so a decimal is never rounded', () => {
      const random = randomSource(seed);
      const event = eventFor(seed);
      const [key, inner] = [random.key(), random.key()];
      expect(auditEvent.safeParse({ ...event, values: { ...event.values, [key]: random.int(0, 99) + 0.1 } }).success).toBe(false);
      expect(auditEvent.safeParse({ ...event, values: { ...event.values, [key]: { [inner]: random.int(0, 99) } } }).success).toBe(false);
    });

    it('checks the W3C trace and span ids', () => {
      const random = randomSource(seed);
      const event = eventFor(seed);
      expect(auditEvent.safeParse({ ...event, spanId: event.traceId.slice(0, 16) }).success).toBe(true);
      expect(auditEvent.safeParse({ ...event, spanId: event.traceId.slice(0, random.int(1, 15)) }).success).toBe(false);
      expect(auditEvent.safeParse({ ...event, traceId: `A${event.traceId.slice(1)}` }).success).toBe(false);
    });

    it('takes each change kind and refuses any other', () => {
      const random = randomSource(seed);
      const event = eventFor(seed);
      for (const action of auditAction.options) expect(auditEvent.safeParse({ ...event, action }).success).toBe(true);
      expect(auditEvent.safeParse({ ...event, action: `${random.pick(auditAction.options)}${random.key()}` }).success).toBe(false);
    });

    it('requires the user name beside the user id', () => {
      const event = eventFor(seed);
      const { userName: _userName, ...withoutName } = event.identity;
      expect(auditEvent.safeParse({ ...event, identity: withoutName }).success).toBe(false);
      expect(auditEvent.safeParse({ ...event, identity: { ...event.identity, userName: '' } }).success).toBe(false);
    });

    it('takes a domain schema of three or four lower-case letters only', () => {
      const random = randomSource(seed);
      const event = eventFor(seed);
      expect(auditEvent.safeParse({ ...event, schema: random.word(5, 8) }).success).toBe(false);
      expect(auditEvent.safeParse({ ...event, schema: event.schema.toUpperCase() }).success).toBe(false);
    });
  });
}
