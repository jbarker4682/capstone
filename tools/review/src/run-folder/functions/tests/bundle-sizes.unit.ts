import { bundleSizes } from '../bundle-sizes.ts';

describe('bundleSizes', () => {
  it('counts characters, bytes and lines per file and in all, and finds CRLF line endings', () => {
    expect(bundleSizes([{ name: 'a.md', text: 'x\r\ny\n' }, { name: 'b.md', text: 'é' }])).toEqual({
      files: [
        { name: 'a.md', characters: 5, bytes: 5, lines: 2, crlf: true },
        { name: 'b.md', characters: 1, bytes: 2, lines: 1, crlf: false },
      ],
      total: { files: 2, characters: 6, bytes: 7, lines: 3 },
    });
  });
});
