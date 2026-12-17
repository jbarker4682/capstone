import { urlWith } from '../../index.ts';

describe('urlWith', () => {
  it('accepts a URL with an allowed protocol and a host', () => {
    expect(urlWith('https://example.test/a', ['https:'])).toBe('https://example.test/a');
  });

  it('refuses another protocol, a URL without a host, and text that is no URL', () => {
    expect([urlWith('http://example.test', ['https:']), urlWith('file:///tmp/x', ['file:']), urlWith('example', ['https:'])])
      .toEqual([undefined, undefined, undefined]);
  });
});
