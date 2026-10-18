import { buttonCss } from './Button.tsx';
import { checkboxCss } from './Checkbox.tsx';
import { radioGroupCss } from './RadioGroup.tsx';
import { selectCss } from './Select.tsx';
import { switchCss } from './Switch.tsx';
import { textFieldCss } from './TextField.tsx';

const COMPONENT_CSS = { buttonCss, checkboxCss, radioGroupCss, selectCss, switchCss, textFieldCss };

describe.each(Object.entries(COMPONENT_CSS))('%s', (_name, css) => {
  it('shows a focus ring for keyboard focus', () => {
    expect(css).toContain('[data-focus-visible]');
    expect(css).toContain('var(--ds-theme-focus)');
  });

  it('honours reduced motion and forced colors', () => {
    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
    expect(css).toContain('@media (forced-colors: active)');
  });

  it('uses no literal colors', () => {
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|rgb\(|hsl\(/i);
  });
});
