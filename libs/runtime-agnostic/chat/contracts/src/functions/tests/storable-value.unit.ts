import { randomSource } from 'tools-test-isolated/generate';
import { storableValue } from '../../index.ts';
import { withUnstorable } from './mocks/unstorable-text.mock.ts';

const SEEDS = [1, 2, 3, 4, 5, 6];

describe.each(SEEDS)('storable value (seed %i)', (seed) => {
  const random = randomSource(seed);

  it('makes every string in a value storable, keys too, and keeps numbers, booleans and null', () => {
    const [key, item, nested] = [withUnstorable(random), withUnstorable(random), withUnstorable(random)];
    const inner = random.key();
    const number = random.int(-1000, 1000);
    const flag = random.bool();
    expect(storableValue({ [key.text]: [item.text, number, flag, null, { [inner]: nested.text }] })).toEqual({
      [key.stored]: [item.stored, number, flag, null, { [inner]: nested.stored }],
    });
  });
});
