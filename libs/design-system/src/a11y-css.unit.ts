import { cssDeclarations } from 'tools-test-isolated/css';
import { buttonCss } from './Button.tsx';
import { checkboxCss } from './Checkbox.tsx';
import { dialogCss } from './ConfirmDialog.tsx';
import { navListCss } from './NavList.tsx';
import { radioGroupCss } from './RadioGroup.tsx';
import { selectCss } from './Select.tsx';
import { switchCss } from './Switch.tsx';
import { tableCss } from './Table.tsx';
import { textFieldCss } from './TextField.tsx';

const COMPONENT_CSS = {
  buttonCss,
  checkboxCss,
  dialogCss,
  navListCss,
  radioGroupCss,
  selectCss,
  switchCss,
  tableCss,
  textFieldCss,
};

describe.each(Object.entries(COMPONENT_CSS))('%s', (_name, css) => {
  const declarations = cssDeclarations(css);

  it('shows a focus ring in the theme focus colour for keyboard focus', () => {
    expect(declarations).toContainEqual(
      expect.objectContaining({
        selectorAttributes: expect.arrayContaining(['data-focus-visible']),
        property: 'outline',
        customProperties: expect.arrayContaining(['--ds-theme-focus']),
      }),
    );
  });

  it.each(['(prefers-reduced-motion: reduce)', '(forced-colors: active)'])('has rules for %s', (condition) => {
    expect(declarations.some((declaration) => declaration.conditions.includes(condition))).toBe(true);
  });
});
