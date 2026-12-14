import { readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { type CssDeclaration, cssDeclarations } from 'tools-test-isolated/css';

const project = join(import.meta.dirname, '..', '..');

function files(dir: string): string[] {
  return readdirSync(join(project, dir), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(project, join(entry.parentPath, entry.name)));
}

const SOURCES = files('src')
  .filter((file) => (file.endsWith('.ts') || file.endsWith('.tsx')) && !file.startsWith('src/generated/') && !file.includes('.unit.'))
  .sort((a, b) => a.localeCompare(b));

const LOADED: readonly (readonly [string, Record<string, unknown>])[] = await Promise.all(
  SOURCES.map(async (file) => {
    const mod: Record<string, unknown> = await import(pathToFileURL(join(project, file)).href);

    return [file, mod] as const;
  }),
);

// Every style sheet a module exports (named `<THING>_CSS`), checked as the parsed CSS it produces
const STYLE_SHEETS = LOADED.flatMap(([file, exports]) =>
  Object.entries(exports).flatMap(([name, value]) =>
    name.endsWith('_CSS') && typeof value === 'string' ? [{ name: `${file} ${name}`, css: value }] : [],
  ),
);

const COLOR_FUNCTIONS = new Set(['rgb', 'rgba', 'hsl', 'hsla']);

// Hand-written visual values: colour literals and pixel lengths (tokens own these)
function visualLiterals(declaration: CssDeclaration): string[] {
  return [
    ...declaration.dimensions.filter((dimension) => dimension.unit.toLowerCase() === 'px').map((d) => `${d.value}px`),
    ...declaration.hashColors.map((hash) => `#${hash}`),
    ...declaration.functions.filter((name) => COLOR_FUNCTIONS.has(name.toLowerCase())).map((name) => `${name}()`),
  ];
}

describe('source rules', () => {
  it('has no .css files in source or fixtures', () => {
    expect([...files('src'), ...files('fixtures')].filter((file) => file.endsWith('.css'))).toEqual([]);
  });

  it('checks every source module', () => {
    expect(LOADED.length).toBeGreaterThan(0);
    expect(STYLE_SHEETS.map((sheet) => sheet.name)).toContain('src/components/Button/styles.ts BUTTON_CSS');
  });

  it.each([
    ['color: #0b5cad', '#0b5cad'],
    ['color: rgb(0 0 0)', 'rgb()'],
    ['color: hsl(1 2% 3%)', 'hsl()'],
    ['padding: 8px', '8px'],
    ['width: 0.5PX', '0.5px'],
  ])('detects %s', (declaration, literal) => {
    expect(cssDeclarations(`.a { ${declaration} }`).flatMap(visualLiterals)).toEqual([literal]);
  });

  it.each(STYLE_SHEETS)('$name has no hand-written colors or pixel values', ({ css: sheet }) => {
    expect(cssDeclarations(sheet).flatMap(visualLiterals)).toEqual([]);
  });
});
