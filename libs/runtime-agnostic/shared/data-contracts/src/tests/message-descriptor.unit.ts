import { generate, randomSource, type RandomSource } from 'tools-test-isolated/generate';
import { formatDefault, messageDescriptor, type MessageDescriptor } from '../index.ts';

const SEEDS: readonly number[] = Array.from({ length: 10 }, (_, index) => index + 1);

/** Distinct value names, each with a word or a number. */
function namedValues(random: RandomSource): [string, string | number][] {
  const names = new Set(Array.from({ length: random.int(1, 4) }, () => random.key()));
  return [...names].map((name) => [name, random.bool() ? random.word() : random.int(-1000, 1000)]);
}

for (const seed of SEEDS) {
  describe(`formatDefault (seed ${seed})`, () => {
    it('fills each named value into the text its key names', () => {
      const random = randomSource(seed);
      const values = namedValues(random);
      const words = values.map(() => random.word());
      const tail = random.word();
      const id = random.key();
      const text = `${values.map(([name], index) => `${words[index] ?? ''} {${name}}`).join(' ')} ${tail}`;
      const expected = `${values.map(([, value], index) => `${words[index] ?? ''} ${String(value)}`).join(' ')} ${tail}`;
      expect(formatDefault({ id, values: Object.fromEntries(values) }, { [id]: text })).toBe(expected);
    });

    it('falls back to the default message, then to the key itself', () => {
      const random = randomSource(seed);
      const [id, other, defaultMessage] = [random.key(), `${random.key()}Other`, random.word()];
      expect(formatDefault({ id, defaultMessage }, { [other]: random.word() })).toBe(defaultMessage);
      expect(formatDefault({ id }, { [other]: random.word() })).toBe(id);
    });

    it('prefers the messages over the default message', () => {
      const random = randomSource(seed);
      const [id, text] = [random.key(), random.word()];
      expect(formatDefault({ id, defaultMessage: `${text}Default` }, { [id]: text })).toBe(text);
    });

    it('keeps a placeholder that has no value as written', () => {
      const random = randomSource(seed);
      const [id, name] = [random.key(), random.key()];
      const text = `${random.word()} {${name}}`;
      expect(formatDefault({ id, values: { [`${name}Other`]: random.word() } }, { [id]: text })).toBe(text);
    });

    it('takes a generated descriptor and refuses an empty key, an unknown field, and a value that is not text, a number or a descriptor', () => {
      const random = randomSource(seed);
      const descriptor: MessageDescriptor = messageDescriptor.parse(generate(messageDescriptor, { seed }));
      expect(messageDescriptor.parse(descriptor)).toEqual(descriptor);
      expect(messageDescriptor.safeParse({ ...descriptor, id: '' }).success).toBe(false);
      expect(messageDescriptor.safeParse({ ...descriptor, [`${random.key()}Extra`]: random.word() }).success).toBe(false);
      expect(messageDescriptor.safeParse({ ...descriptor, values: { [random.key()]: random.bool() } }).success).toBe(false);
      expect(messageDescriptor.safeParse({ ...descriptor, values: { [random.key()]: { [`${random.key()}Extra`]: random.word() } } }).success).toBe(false);
    });

    it('formats a value that is a descriptor first, from the same messages, falling back as any descriptor does', () => {
      const random = randomSource(seed);
      const [id, inner, name, word, tail, number] = [random.key(), `${random.key()}Inner`, random.key(), random.word(), random.word(), random.int(-1000, 1000)];
      const messages = { [id]: `${word} {${name}}`, [inner]: `{${name}} ${tail}` };
      expect(formatDefault({ id, values: { [name]: { id: inner, values: { [name]: number } } } }, messages)).toBe(`${word} ${String(number)} ${tail}`);
      const defaultMessage = random.word();
      expect(formatDefault({ id, values: { [name]: { id: `${inner}Unlisted`, defaultMessage } } }, messages)).toBe(`${word} ${defaultMessage}`);
    });

    it('takes a descriptor nested in another, and one saved with its default message', () => {
      const random = randomSource(seed);
      const inner: MessageDescriptor = messageDescriptor.parse(generate(messageDescriptor, { seed: seed + 100 }));
      const outer = { id: random.key(), values: { [random.key()]: inner }, defaultMessage: random.word() };
      expect(messageDescriptor.parse(outer)).toEqual(outer);
    });
  });
}
