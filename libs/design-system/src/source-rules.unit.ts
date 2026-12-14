import { readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { type CssDeclaration, cssDeclarations } from 'tools-test-isolated/css';
import * as Alert from './Alert.tsx';
import * as Button from './Button.tsx';
import * as Card from './Card.tsx';
import * as Checkbox from './Checkbox.tsx';
import * as CollapsiblePanel from './CollapsiblePanel.tsx';
import * as ConfirmDialog from './ConfirmDialog.tsx';
import * as css from './css.ts';
import * as designSystemChoice from './design-system-choice.ts';
import * as DesignSystemPicker from './DesignSystemPicker.tsx';
import * as Form from './Form.tsx';
import * as icons from './icons.tsx';
import * as index from './index.ts';
import * as MenuButton from './MenuButton.tsx';
import * as NavList from './NavList.tsx';
import * as NumberField from './NumberField.tsx';
import * as Page from './Page.tsx';
import * as pageDesignSystem from './page-design-system.ts';
import * as ProgressIndicator from './ProgressIndicator.tsx';
import * as RadioGroup from './RadioGroup.tsx';
import * as remPixels from './rem-pixels.ts';
import * as Root from './Root.tsx';
import * as Select from './Select.tsx';
import * as Stack from './Stack.tsx';
import * as styleSheet from './style-sheet.ts';
import * as styles from './styles.ts';
import * as Switch from './Switch.tsx';
import * as systemOption from './system-option.ts';
import * as systems from './systems.ts';
import * as Table from './Table.tsx';
import * as TextArea from './TextArea.tsx';
import * as TextField from './TextField.tsx';

const project = join(import.meta.dirname, '..');

function files(dir: string): string[] {
  return readdirSync(join(project, dir), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(project, join(entry.parentPath, entry.name)));
}

const MODULES: Record<string, Record<string, unknown>> = {
  'src/Alert.tsx': Alert,
  'src/Button.tsx': Button,
  'src/Card.tsx': Card,
  'src/Checkbox.tsx': Checkbox,
  'src/CollapsiblePanel.tsx': CollapsiblePanel,
  'src/ConfirmDialog.tsx': ConfirmDialog,
  'src/css.ts': css,
  'src/design-system-choice.ts': designSystemChoice,
  'src/DesignSystemPicker.tsx': DesignSystemPicker,
  'src/Form.tsx': Form,
  'src/icons.tsx': icons,
  'src/index.ts': index,
  'src/MenuButton.tsx': MenuButton,
  'src/NavList.tsx': NavList,
  'src/NumberField.tsx': NumberField,
  'src/Page.tsx': Page,
  'src/page-design-system.ts': pageDesignSystem,
  'src/ProgressIndicator.tsx': ProgressIndicator,
  'src/RadioGroup.tsx': RadioGroup,
  'src/rem-pixels.ts': remPixels,
  'src/Root.tsx': Root,
  'src/Select.tsx': Select,
  'src/Stack.tsx': Stack,
  'src/style-sheet.ts': styleSheet,
  'src/styles.ts': styles,
  'src/Switch.tsx': Switch,
  'src/system-option.ts': systemOption,
  'src/systems.ts': systems,
  'src/Table.tsx': Table,
  'src/TextArea.tsx': TextArea,
  'src/TextField.tsx': TextField,
};

// Every style sheet a module exports (named `<thing>Css`), checked as the parsed CSS it produces
const STYLE_SHEETS = Object.entries(MODULES).flatMap(([file, exports]) =>
  Object.entries(exports).flatMap(([name, value]) =>
    name.endsWith('Css') && typeof value === 'string' ? [{ name: `${file} ${name}`, css: value }] : [],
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
    const sources = files('src').filter(
      (file) => (file.endsWith('.ts') || file.endsWith('.tsx')) && !file.startsWith('src/generated/') && !file.includes('.unit.'),
    );
    expect(Object.keys(MODULES).sort()).toEqual(sources.sort());
    expect(STYLE_SHEETS.map((sheet) => sheet.name)).toContain('src/Button.tsx buttonCss');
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
