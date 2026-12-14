import { cssDeclarations } from 'tools-test-isolated/css';
import { styleSheet, type StyleRules } from '../style-sheet.ts';
import { scope, scoped } from '../styles.ts';

const token = () => crypto.randomUUID().slice(0, 8);

describe('styleSheet', () => {
  it('converts camelCase declarations to kebab-case and preserves CSS custom properties', () => {
    const className = `box-${token()}`;
    const [sample = 0] = crypto.getRandomValues(new Uint32Array(1));
    const gutterRem = `${1 + (sample % 6)}rem`;
    const css = styleSheet({
      [`[data-ds] .${className}`]: {
        '--test-gutter': gutterRem,
        flexDirection: 'column',
        marginBlockStart: 'auto',
        minHeight: 0,
        paddingInline: 'var(--test-gutter)',
      },
    });
    const declarations = cssDeclarations(css);
    const properties = declarations.map((declaration) => declaration.property);

    expect(properties).toEqual(['--test-gutter', 'flex-direction', 'margin-block-start', 'min-height', 'padding-inline']);
    expect(css).toContain(`--test-gutter: ${gutterRem};`);
    expect(css).toContain('min-height: 0;');
    expect(css).not.toContain('0px');
  });

  it('omits undefined declarations and empty rule blocks', () => {
    const kept = `kept-${token()}`;
    const empty = `empty-${token()}`;
    const css = styleSheet({
      [`[data-ds] .${empty}`]: {
        display: undefined,
      },
      [`[data-ds] .${kept}`]: {
        display: 'flex',
        flexGrow: 1,
        gap: undefined,
      },
    });
    const declarations = cssDeclarations(css);

    expect(css).not.toContain(empty);
    expect(declarations.map((declaration) => declaration.property)).toEqual(['display', 'flex-grow']);
  });

  it('serializes nested @container and @media at-rules and composes with scoped()', () => {
    const containerName = `row-${token()}`;
    const paneClass = `pane-${token()}`;
    const nested: StyleRules = {
      [`[data-ds] .${paneClass}`]: {
        display: 'flex',
        minWidth: 0,
      },
    };
    const css = styleSheet({
      [`@container ${containerName} (width < 40rem)`]: nested,
      '@media (prefers-reduced-motion: reduce)': {
        [`[data-ds] .${paneClass}`]: {
          transition: 'none',
        },
      },
    });
    const rewritten = scoped(css);
    const declarations = cssDeclarations(rewritten);

    expect(css).toContain(`@container ${containerName} (width < 40rem) {`);
    expect(css).toContain('@media (prefers-reduced-motion: reduce) {');
    expect(rewritten).toContain(scope);
    expect(declarations.map((declaration) => declaration.property)).toEqual(['display', 'min-width', 'transition']);
  });
});
