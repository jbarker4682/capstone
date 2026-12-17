import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  catalogMessageKeys,
  catalogMessages,
  FIELD_MESSAGE_KEYS,
  FIELD_MESSAGES,
  measureMessageKeys,
  RULE_MESSAGE_KEYS,
  RULE_MESSAGES,
  type MessageDescriptor,
  type Messages,
} from 'runtime-agnostic-chat-contracts';
import { randomSource, type RandomSource } from 'tools-test-isolated/generate';
import { formatMessage, formatMessageParts, MessagesProvider, sharedMessages, useFormatMessage } from '../messages.ts';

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

  it("formats a value that is a descriptor first: its key's message in the same messages, else its default", () => {
    const [name, nestedId, nestedText, nestedDefault] = [fresh(), fresh(), fresh(), fresh()];
    const descriptor = { id, values: { [name]: { id: nestedId, defaultMessage: nestedDefault } } };
    const messages = { [id]: `${text} {${name}}` };
    expect(formatMessage(messages, descriptor)).toBe(`${text} ${nestedDefault}`);
    expect(formatMessage({ ...messages, [nestedId]: nestedText }, descriptor)).toBe(`${text} ${nestedText}`);
  });
});

describe.each(SEEDS)('a measure label (seed %i)', (seed) => {
  const random = randomSource(seed);
  const fresh = freshKeys(random);

  // As the service sends one (#328): the aggregate's key, with the measured column's own label nested in it
  it("formats each aggregate's template with the column's label: the page's text for its key, else its default", () => {
    for (const id of Object.values(measureMessageKeys)) {
      const template = catalogMessages[id];
      if (template === undefined) throw new Error(`no en-US template for ${id}`);
      const column = { id: fresh(), defaultMessage: fresh() };
      const pageText = fresh();
      expect(formatMessage(sharedMessages, { id, values: { column } })).toBe(template.replace('{column}', column.defaultMessage));
      expect(formatMessage({ ...sharedMessages, [column.id]: pageText }, { id, values: { column } })).toBe(template.replace('{column}', pageText));
    }
  });
});

describe.each(SEEDS)('formatMessageParts (seed %i)', (seed) => {
  const random = randomSource(seed);
  const fresh = freshKeys(random);

  it('puts each element at its placeholder and formats the rest as formatMessage does', () => {
    const [id, text, element, value, word] = [fresh(), fresh(), fresh(), fresh(), fresh()];
    const shownValue = random.int(0, 999);
    const messages = { [id]: `${text} {${element}}, {${value}}` };
    const parts = formatMessageParts(messages, { id }, { [element]: createElement('b', null, word), [value]: shownValue });
    expect(renderToStaticMarkup(createElement('p', null, parts))).toBe(renderToStaticMarkup(createElement('p', null, `${text} `, createElement('b', null, word), `, ${shownValue}`)));
  });

  it('is the formatted text alone when no value is an element', () => {
    const [id, text, name, value] = [fresh(), fresh(), fresh(), fresh()];
    const messages = { [id]: `{${name}} ${text}` };
    expect(formatMessageParts(messages, { id }, { [name]: value })).toEqual([formatMessage(messages, { id }, { [name]: value })]);
  });
});

describe('sharedMessages', () => {
  const SOURCES: readonly (readonly [unknown, Messages])[] = [
    [FIELD_MESSAGE_KEYS, FIELD_MESSAGES],
    [RULE_MESSAGE_KEYS, RULE_MESSAGES],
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
    const id = random.pick(keysOf(FIELD_MESSAGE_KEYS));
    expect(shown({ id })).toBe(paragraph(formatMessage(sharedMessages, { id })));
  });
});
