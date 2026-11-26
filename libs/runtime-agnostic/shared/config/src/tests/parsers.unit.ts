import { integer, nonEmpty, urlWith } from '../parsers.ts';

describe('integer', () => {
  it('accepts digits within the range, the bounds included', () => {
    expect([integer('3', 3, 9), integer('9', 3, 9), integer('5', 3, 9)]).toEqual([3, 9, 5]);
  });

  it('refuses a value outside the range', () => {
    expect([integer('2', 3, 9), integer('10', 3, 9)]).toEqual([undefined, undefined]);
  });

  it('refuses anything but plain digits', () => {
    expect(['-1', '1.5', '1e3', ' 4', '', 'x'].map((raw) => integer(raw, 0, 10_000))).toEqual(Array(6).fill(undefined));
  });
});

describe('urlWith', () => {
  it('accepts a URL with an allowed protocol and a host', () => {
    expect(urlWith('https://example.test/a', ['https:'])).toBe('https://example.test/a');
  });

  it('refuses another protocol, a URL without a host, and text that is no URL', () => {
    expect([urlWith('http://example.test', ['https:']), urlWith('file:///tmp/x', ['file:']), urlWith('example', ['https:'])])
      .toEqual([undefined, undefined, undefined]);
  });
});

describe('nonEmpty', () => {
  it('accepts text with a character that is not a space, unchanged', () => {
    expect(nonEmpty(' a ')).toBe(' a ');
  });

  it('refuses empty text and text of spaces only', () => {
    expect([nonEmpty(''), nonEmpty('  ')]).toEqual([undefined, undefined]);
  });
});
