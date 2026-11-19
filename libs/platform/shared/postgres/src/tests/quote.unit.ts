import { quoteIdent, quoteLiteral } from '../quote.ts';

describe('quoteLiteral', () => {
  it.each([
    ['plain', 'abc', "'abc'"],
    ['a quote', "it's", "'it''s'"],
    ['a backslash', 'a\\b', "'a\\b'"],
    ['a quote after a backslash', "a\\'b", "'a\\''b'"],
    ['an injection attempt', "x'; DROP ROLE admin; --", "'x''; DROP ROLE admin; --'"],
  ])('quotes %s', (_label, value, quoted) => {
    expect(quoteLiteral(value)).toBe(quoted);
  });

  it('refuses a NUL character', () => {
    expect(() => quoteLiteral('a\0b')).toThrow(TypeError);
  });
});

describe('quoteIdent', () => {
  it.each([
    ['plain', 'acme_fin_rdr_lgn', '"acme_fin_rdr_lgn"'],
    ['a double quote', 'a"b', '"a""b"'],
  ])('quotes %s', (_label, name, quoted) => {
    expect(quoteIdent(name)).toBe(quoted);
  });
});
