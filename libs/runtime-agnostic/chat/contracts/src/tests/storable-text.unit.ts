import { randomSource, type RandomSource } from 'tools-test-isolated/generate';
import { storableText, storableValue } from '../index.ts';

const SEEDS = [1, 2, 3, 4, 5, 6];
const REPLACEMENT = '�';
// Kept as they are: white space, characters outside ASCII, and an astral one, which is a surrogate pair
const KEPT = [' ', '\t', '\n', 'é', '中', '😀'];

// Whole characters, so a character put in between two of them never splits a surrogate pair
const piecesOf = (random: RandomSource): string[] => Array.from({ length: random.int(1, 8) }, () => (random.bool() ? random.word() : random.pick(KEPT)));

// A character PostgreSQL cannot store: NUL, or either half of a surrogate pair on its own
const unstorable = (random: RandomSource): string => String.fromCharCode(random.pick([0x0000, random.int(0xd800, 0xdbff), random.int(0xdc00, 0xdfff)]));

/** Generated text with one unstorable character put in at a random place, and that text as it should be stored. */
function withUnstorable(random: RandomSource): { readonly text: string; readonly stored: string } {
  const pieces = piecesOf(random);
  const at = random.int(0, pieces.length);
  const around = (middle: string): string => [...pieces.slice(0, at), middle, ...pieces.slice(at)].join('');
  return { text: around(unstorable(random)), stored: around(REPLACEMENT) };
}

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
