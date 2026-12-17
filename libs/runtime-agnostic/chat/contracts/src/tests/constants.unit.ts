import { measure } from 'runtime-agnostic-shared-data-contracts';
import { A2UI_MESSAGES, MEASURE_MESSAGE_KEYS } from '../index.ts';

describe('measure labels', () => {
  it('give every aggregate a query can ask for its own key, with en-US text that names the column', () => {
    const keys = measure.shape.fn.options.map((fn) => MEASURE_MESSAGE_KEYS[fn]);
    expect(new Set(keys).size).toBe(keys.length);
    for (const key of keys) {
      expect(A2UI_MESSAGES[key], key).toContain('{column}');
    }
  });
});
