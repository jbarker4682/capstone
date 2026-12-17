import { cssDeclarations } from 'tools-test-isolated/css';
import { BUTTON_CSS } from '../components/Button/styles.ts';
import { CHECKBOX_CSS } from '../components/Checkbox/styles.ts';
import { COLLAPSIBLE_PANEL_CSS } from '../components/CollapsiblePanel/styles.ts';
import { DIALOG_CSS } from '../components/ConfirmDialog/styles.ts';
import { DATA_TABLE_CSS } from '../components/DataTable/styles.ts';
import { MENU_BUTTON_CSS } from '../components/MenuButton/styles.ts';
import { NAV_LIST_CSS } from '../components/NavList/styles.ts';
import { RADIO_GROUP_CSS } from '../components/RadioGroup/styles.ts';
import { SELECT_CSS } from '../components/Select/styles.ts';
import { SWITCH_CSS } from '../components/Switch/styles.ts';
import { TEXT_AREA_CSS } from '../components/TextArea/styles.ts';
import { TEXT_FIELD_CSS } from '../components/TextField/styles.ts';

const COMPONENT_CSS = {
  BUTTON_CSS,
  CHECKBOX_CSS,
  COLLAPSIBLE_PANEL_CSS,
  DATA_TABLE_CSS,
  DIALOG_CSS,
  MENU_BUTTON_CSS,
  NAV_LIST_CSS,
  RADIO_GROUP_CSS,
  SELECT_CSS,
  SWITCH_CSS,
  TEXT_AREA_CSS,
  TEXT_FIELD_CSS,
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
