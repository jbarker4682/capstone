import { nonEmpty } from '../../index.ts';

describe('nonEmpty', () => {
  it('accepts text with a character that is not a space, unchanged', () => {
    expect(nonEmpty(' a ')).toBe(' a ');
  });

  it('refuses empty text and text of spaces only', () => {
    expect([nonEmpty(''), nonEmpty('  ')]).toEqual([undefined, undefined]);
  });
});
