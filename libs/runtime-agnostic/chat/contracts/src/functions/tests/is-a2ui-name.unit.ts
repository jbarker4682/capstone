import { isA2UIName } from '../../index.ts';
import { NAMES } from '../../zod-schemas/tests/mocks/a2ui-responses.mock.ts';

describe('isA2UIName', () => {
  it('knows an A2UI name only by its own entries', () => {
    for (const name of NAMES) {
      expect(isA2UIName(name)).toBe(true);
    }
    for (const name of ['toString', 'constructor', '__proto__', 'hasOwnProperty']) {
      expect(isA2UIName(name)).toBe(false);
    }
  });
});
