import { generate, randomSource } from 'tools-test-isolated/generate';
import { messageDescriptor, type MessageDescriptor } from '../../index.ts';

const SEEDS: readonly number[] = Array.from({ length: 10 }, (_, index) => index + 1);

for (const seed of SEEDS) {
  describe(`messageDescriptor (seed ${seed})`, () => {
    it('takes a generated descriptor and refuses an empty key, an unknown field, and a value that is not text, a number or a descriptor', () => {
      const random = randomSource(seed);
      const descriptor: MessageDescriptor = messageDescriptor.parse(generate(messageDescriptor, { seed }));
      expect(messageDescriptor.parse(descriptor)).toEqual(descriptor);
      expect(messageDescriptor.safeParse({ ...descriptor, id: '' }).success).toBe(false);
      expect(messageDescriptor.safeParse({ ...descriptor, [`${random.key()}Extra`]: random.word() }).success).toBe(false);
      expect(messageDescriptor.safeParse({ ...descriptor, values: { [random.key()]: random.bool() } }).success).toBe(false);
      expect(messageDescriptor.safeParse({ ...descriptor, values: { [random.key()]: { [`${random.key()}Extra`]: random.word() } } }).success).toBe(false);
    });

    it('takes a descriptor nested in another, and one saved with its default message', () => {
      const random = randomSource(seed);
      const inner: MessageDescriptor = messageDescriptor.parse(generate(messageDescriptor, { seed: seed + 100 }));
      const outer = { id: random.key(), values: { [random.key()]: inner }, defaultMessage: random.word() };
      expect(messageDescriptor.parse(outer)).toEqual(outer);
    });
  });
}
