import { cssDeclarations } from '../css.ts';

describe('cssDeclarations', () => {
  it('lists each declaration with its selector, property, and value', () => {
    const [first, second] = cssDeclarations('.a { color: red; margin: 0 }');
    expect(first).toMatchObject({ selector: '.a', property: 'color', value: 'red', conditions: [] });
    expect(second).toMatchObject({ selector: '.a', property: 'margin', value: '0' });
  });

  it('takes the value apart into dimensions, hex colours, functions, and custom properties', () => {
    const [declaration] = cssDeclarations('.a { border: 2px solid #0b5cad; outline: 1rem solid var(--focus); color: rgb(0 0 0) }');
    expect(declaration).toMatchObject({ dimensions: [{ value: '2', unit: 'px' }], hashColors: ['0b5cad'] });
    const [, outline, color] = cssDeclarations('.a { border: 0; outline: 1rem solid var(--focus); color: rgb(0 0 0) }');
    expect(outline).toMatchObject({ functions: ['var'], customProperties: ['--focus'] });
    expect(color?.functions).toEqual(['rgb']);
  });

  it('names the attributes in the selector', () => {
    const [declaration] = cssDeclarations('[data-ds] .b[data-focus-visible] { outline: none }');
    expect(declaration?.selectorAttributes).toEqual(['data-ds', 'data-focus-visible']);
  });

  it('records the enclosing media conditions, outermost first', () => {
    const declarations = cssDeclarations(
      '@media (forced-colors: active) { @media (prefers-reduced-motion: reduce) { .a { animation: none } } }',
    );
    expect(declarations.map((declaration) => declaration.conditions)).toEqual([
      ['(forced-colors: active)', '(prefers-reduced-motion: reduce)'],
    ]);
  });

  it('ignores comments, so text in a comment is never a value', () => {
    expect(cssDeclarations('/* 1px #fff */ .a { /* rgb(0 0 0) */ width: 1rem }')).toMatchObject([
      { property: 'width', dimensions: [{ value: '1', unit: 'rem' }], hashColors: [], functions: [] },
    ]);
  });
});
