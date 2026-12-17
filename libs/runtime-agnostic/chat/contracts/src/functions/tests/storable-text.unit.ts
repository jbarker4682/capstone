import { randomSource } from 'tools-test-isolated/generate';
import { storableText } from '../../index.ts';
import { piecesOf, withUnstorable } from './mocks/unstorable-text.mock.ts';

const SEEDS = [1, 2, 3, 4, 5, 6];

describe.each(SEEDS)('storable text (seed %i)', (seed) => {
  const random = randomSource(seed);

  it('keeps text with no NUL and no lone surrogate as it is, surrogate pairs included', () => {
    const text = piecesOf(random).join('');
    expect(storableText(text)).toBe(text);
  });

  it('turns a NUL or a lone surrogate into U+FFFD and keeps the rest', () => {
    const { text, stored } = withUnstorable(random);
    expect(storableText(text)).toBe(stored);
  });
});
