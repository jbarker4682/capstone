import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const project = join(import.meta.dirname, '..');

function files(dir: string): string[] {
  return readdirSync(join(project, dir), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(project, join(entry.parentPath, entry.name)));
}

// Hand-written visual values: color literals and pixel lengths (tokens own these)
const VISUAL_LITERAL = /#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(|\d+(\.\d+)?px\b/i;

const sources = files('src').filter(
  (file) => /\.tsx?$/.test(file) && !file.startsWith('src/generated/') && !/\.unit\.tsx?$/.test(file),
);

describe('source rules', () => {
  it('has no .css files in source or fixtures', () => {
    expect([...files('src'), ...files('fixtures')].filter((file) => file.endsWith('.css'))).toEqual([]);
  });

  it.each(['color: #0b5cad', 'rgb(0 0 0)', 'hsl(1 2% 3%)', 'padding: 8px', 'width: 0.5px'])('detects %s', (sample) => {
    expect(sample).toMatch(VISUAL_LITERAL);
  });

  it('checks every hand-written source file', () => {
    expect(sources).toContain('src/Button.tsx');
    expect(sources).not.toContain('src/generated/tokens.ts');
  });

  it.each(sources)('%s has no hand-written colors or pixel values', (file) => {
    expect(readFileSync(join(project, file), 'utf8')).not.toMatch(VISUAL_LITERAL);
  });
});
