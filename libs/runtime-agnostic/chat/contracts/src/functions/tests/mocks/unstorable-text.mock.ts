import type { RandomSource } from 'tools-test-isolated/generate';

const REPLACEMENT = '�';
// Kept as they are: white space, characters outside ASCII, and an astral one, which is a surrogate pair
const KEPT = [' ', '\t', '\n', 'é', '中', '😀'];

/** Whole characters, so a character put in between two of them never splits a surrogate pair. */
export const piecesOf = (random: RandomSource): string[] => Array.from({ length: random.int(1, 8) }, () => (random.bool() ? random.word() : random.pick(KEPT)));

// A character PostgreSQL cannot store: NUL, or either half of a surrogate pair on its own
const unstorable = (random: RandomSource): string => String.fromCharCode(random.pick([0x0000, random.int(0xd800, 0xdbff), random.int(0xdc00, 0xdfff)]));

/** Generated text with one unstorable character put in at a random place, and that text as it should be stored. */
export function withUnstorable(random: RandomSource): { readonly text: string; readonly stored: string } {
  const pieces = piecesOf(random);
  const at = random.int(0, pieces.length);
  const around = (middle: string): string => [...pieces.slice(0, at), middle, ...pieces.slice(at)].join('');
  return { text: around(unstorable(random)), stored: around(REPLACEMENT) };
}
