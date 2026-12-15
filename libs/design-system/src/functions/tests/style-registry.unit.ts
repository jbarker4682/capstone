import { SCOPE, SCOPE_ATTR } from '../../constants.ts';
import { acquireStyle } from '../acquire-style.ts';
import { releaseStyle } from '../release-style.ts';
import { scoped } from '../scoped.ts';

const styles = () => [...document.head.querySelectorAll<HTMLStyleElement>('style[data-ds-style]')];

afterEach(() => {
  for (const element of styles()) {
    element.remove();
  }
});

describe('scope', () => {
  it('is one attribute selector per module instance', () => {
    expect(SCOPE).toBe(`[data-ds="${SCOPE_ATTR['data-ds']}"]`);
    expect(SCOPE_ATTR['data-ds']).toMatch(/^[0-9a-f]{8}$/);
  });

  it('rewrites every generic [data-ds] selector', () => {
    expect(scoped('[data-ds], [data-ds][data-ds-theme="dark"] .x {}')).toBe(`${SCOPE}, ${SCOPE}[data-ds-theme="dark"] .x {}`);
  });
});

describe('style registry', () => {
  it('importing the module added nothing to the page', () => {
    expect(styles()).toEqual([]);
  });

  it('inserts one scoped element per id and removes it with the last user', () => {
    acquireStyle('button', '[data-ds] .b {}');
    acquireStyle('button', '[data-ds] .b {}');
    expect(styles()).toHaveLength(1);
    expect(styles()[0]?.dataset['dsStyle']).toBe(`${SCOPE_ATTR['data-ds']}:button`);
    expect(styles()[0]?.textContent).toBe(`${SCOPE} .b {}`);

    releaseStyle('button');
    expect(styles()).toHaveLength(1);
    releaseStyle('button');
    expect(styles()).toHaveLength(0);
  });

  it('ignores releasing an unknown id', () => {
    expect(() => releaseStyle('never')).not.toThrow();
  });
});
