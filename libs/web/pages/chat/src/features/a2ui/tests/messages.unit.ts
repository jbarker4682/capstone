import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  catalogMessageKeys,
  catalogMessages,
  fieldMessageKeys,
  fieldMessages,
  ruleMessageKeys,
  ruleMessages,
  type MessageDescriptor,
  type Messages,
} from 'runtime-agnostic-chat-contracts';
import { randomSource, type RandomSource } from 'tools-test-isolated/generate';
import { formatMessage, MessagesProvider, sharedMessages, useFormatMessage } from '../messages.ts';

const SEEDS = [1, 2, 3, 4, 5, 6];

/** Every message key a keys object names, at any depth. */
function keysOf(keys: unknown): string[] {
  if (typeof keys === 'string') return [keys];
  if (typeof keys !== 'object' || keys === null) return [];
  return Object.values(keys).flatMap(keysOf);
}

/** Keys never handed out twice, so a key, a text, a placeholder and a value never share a name. */
function freshKeys(random: RandomSource): () => string {
  const used = new Set<string>();
  return () => {
    let key = random.key();
    while (used.has(key)) key = random.key();
    used.add(key);
    return key;
  };
}

function Probe({ descriptor }: { readonly descriptor: MessageDescriptor }) {
  const format = useFormatMessage();
  return createElement('p', null, format(descriptor));
}

/** The descriptor as a view shows it: in the provider's messages when given, else without a provider. */
const shown = (descriptor: MessageDescriptor, messages?: Messages): string =>
  renderToStaticMarkup(messages === undefined ? createElement(Probe, { descriptor }) : createElement(MessagesProvider, { value: messages }, createElement(Probe, { descriptor })));

const paragraph = (text: string): string => renderToStaticMarkup(createElement('p', null, text));

describe.each(SEEDS)('formatMessage (seed %i)', (seed) => {
  const random = randomSource(seed);
  const fresh = freshKeys(random);
  const id = fresh();
  const text = fresh();
  const fallback = fresh();

  it("uses the key's message over the descriptor's default", () => {
    expect(formatMessage({ [id]: text }, { id, defaultMessage: fallback })).toBe(text);
  });

  it('falls back to the default, then to the key itself', () => {
    expect(formatMessage({ [fresh()]: text }, { id, defaultMessage: fallback })).toBe(fallback);
    expect(formatMessage({}, { id })).toBe(id);
  });

  it("fills each placeholder from the descriptor's values and the call's, the call's winning", () => {
    const [own, shared] = [fresh(), fresh()];
    const [ownValue, sharedValue, callValue] = [fresh(), random.int(0, 999), fresh()];
    const messages = { [id]: `{${own}} ${text} {${shared}}` };
    expect(formatMessage(messages, { id, values: { [own]: ownValue, [shared]: sharedValue } })).toBe(`${ownValue} ${text} ${sharedValue}`);
    expect(formatMessage(messages, { id, values: { [own]: ownValue, [shared]: sharedValue } }, { [shared]: callValue })).toBe(`${ownValue} ${text} ${callValue}`);
  });

  it('leaves a placeholder that has no value as written', () => {
    const placeholder = `{${fresh()}}`;
    expect(formatMessage({ [id]: placeholder }, { id, values: { [fresh()]: fresh() } })).toBe(placeholder);
  });
});

describe('sharedMessages', () => {
  const SOURCES: readonly (readonly [unknown, Messages])[] = [
    [fieldMessageKeys, fieldMessages],
    [ruleMessageKeys, ruleMessages],
    [catalogMessageKeys, catalogMessages],
  ];

  it("holds every shared check's and the catalog's message, as each states it", () => {
    for (const [keys, messages] of SOURCES) {
      for (const key of keysOf(keys)) {
        expect(sharedMessages[key], key).toEqual(expect.any(String));
        expect(sharedMessages[key], key).toBe(messages[key]);
      }
    }
  });
});

describe.each(SEEDS)('useFormatMessage (seed %i)', (seed) => {
  const random = randomSource(seed);
  const fresh = freshKeys(random);

  it("formats in the provider's messages", () => {
    const [id, text] = [fresh(), fresh()];
    expect(shown({ id }, { [id]: text })).toBe(paragraph(text));
  });

  it("formats in the shared messages when no provider gives the page's", () => {
    const id = random.pick(keysOf(fieldMessageKeys));
    expect(shown({ id })).toBe(paragraph(formatMessage(sharedMessages, { id })));
  });
});
