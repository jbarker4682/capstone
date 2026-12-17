import { generate, randomSource } from 'tools-test-isolated/generate';
import type { ZodType } from 'zod';
import { answerEvent, conversationSummary, errorEvent, progressEvent, turnStatus, turnView } from '../../index.ts';

const SEEDS = [1, 2, 3, 4, 5, 6];

const make = <T>(schema: ZodType<T>, seed: number): T => schema.parse(generate(schema, { seed }));

const answered = answerEvent.shape.turn.shape.status.value;
const failures = errorEvent.shape.turn.shape.status.options;

describe('POST /turns event statuses', () => {
  it('reports every terminal status as either an answer or an error, never both', () => {
    expect([answered, ...failures].sort()).toEqual([...turnStatus.options].sort());
  });
});

describe.each(SEEDS)('POST /turns events (seed %i)', (seed) => {
  const random = randomSource(seed);
  const conversation = make(conversationSummary, seed);
  const turn = make(turnView, seed + 100);

  it.each(progressEvent.shape.phase.options)('reports progress by the friendly phase %s', (phase) => {
    expect(progressEvent.safeParse({ phase }).success).toBe(true);
  });

  it('reports no other progress, such as a tool name', () => {
    expect(progressEvent.safeParse({ phase: `${random.word()} ${random.key()}` }).success).toBe(false);
  });

  it('answers only with an answered turn', () => {
    expect(answerEvent.safeParse({ conversation, turn: { ...turn, status: answered } }).success).toBe(true);
    for (const status of failures) expect(answerEvent.safeParse({ conversation, turn: { ...turn, status } }).success).toBe(false);
  });

  it('reports every other terminal turn as an error, always with its conversation', () => {
    for (const status of failures) {
      expect(errorEvent.safeParse({ conversation, turn: { ...turn, status } }).success).toBe(true);
      expect(errorEvent.safeParse({ turn: { ...turn, status } }).success).toBe(false);
    }
    expect(errorEvent.safeParse({ conversation, turn: { ...turn, status: answered } }).success).toBe(false);
  });
});
