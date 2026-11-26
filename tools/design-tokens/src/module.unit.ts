import { HEADER, renderOptionModule, renderTokensModule, variableName } from './module.ts';

describe('variableName', () => {
  it('prefixes and dashes token ids', () => {
    expect(variableName('theme.accent-text')).toBe('--ds-theme-accent-text');
  });
});

describe('renderTokensModule', () => {
  it('exports a sorted typed vars map and the id type', () => {
    expect(renderTokensModule(['theme.text', 'color.blue.600'])).toBe(
      [
        HEADER,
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

describe('renderOptionModule', () => {
  it('exports one option object with its key, label and CSS text', () => {
    expect(renderOptionModule('a', 'Option "A"', 'a { --x: 1; }')).toBe(
      [HEADER, 'export const option = { key: "a", label: "Option \\"A\\"", tokensCss: "a { --x: 1; }" };', ''].join('\n'),
    );
  });
});
