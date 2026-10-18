import { HEADER, renderModule, variableName } from './module.ts';

describe('variableName', () => {
  it('prefixes and dashes token ids', () => {
    expect(variableName('theme.accent-text')).toBe('--ds-theme-accent-text');
  });
});

describe('renderModule', () => {
  it('exports the CSS text, a sorted typed vars map, and the id type', () => {
    expect(renderModule('a { --x: 1; }', ['theme.text', 'color.blue.600'])).toBe(
      [
        HEADER,
        'export const tokensCss = "a { --x: 1; }";',
        'export const vars = {',
        "  'color.blue.600': 'var(--ds-color-blue-600)',",
        "  'theme.text': 'var(--ds-theme-text)',",
        '} as const;',
        'export type TokenId = keyof typeof vars;',
        '',
      ].join('\n'),
    );
  });
});
