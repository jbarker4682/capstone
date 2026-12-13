import { randomSource } from 'tools-test-isolated/generate';
import { formatAsOf } from '../../../a2ui/format-value.ts';
import { conversationSummary } from '../ConversationHeader.tsx';

// The header's summary over generated counts and times; the date reads as every other time on the page does

const SEEDS = [1, 2, 3];

describe.each(SEEDS)('conversationSummary (seed %i)', (seed) => {
  const random = randomSource(seed);
  const many = random.int(2, 99);
  const lastAnswer = random.timestamp();

  it('counts one question in the singular', () => {
    expect(conversationSummary(1, undefined)).toBe('1 question');
  });

  it('counts more than one question in the plural', () => {
    expect(conversationSummary(many, undefined)).toBe(`${many} questions`);
  });

  it("adds when the last answer was recorded, in the reader's local date and time", () => {
    expect(conversationSummary(1, lastAnswer)).toBe(`1 question · last answer ${formatAsOf(lastAnswer)}`);
    expect(conversationSummary(many, lastAnswer)).toBe(`${many} questions · last answer ${formatAsOf(lastAnswer)}`);
  });
});
