import { cssDeclarations } from 'tools-test-isolated/css';
import type { CollapsiblePanelTiers } from '../../types.ts';
import { collapsiblePanelTiersCss } from '../collapsible-panel-tiers-css.ts';

// Generated widths and container name: the tier rules hold for any tiers a page gives (quarter-rem steps, hidden below
// rail, as a page's sums give them)
const word = () => crypto.randomUUID().slice(0, 8);
const quarters = (from: number, span: number) => {
  const [sample = 0] = crypto.getRandomValues(new Uint32Array(1));

  return from + (sample % (span * 4)) / 4;
};

function generatedTiers(): CollapsiblePanelTiers {
  const hiddenBelow = quarters(20, 20);

  return {
    container: `row-${word()}`,
    hiddenBelow,
    railBelow: hiddenBelow + quarters(1, 20),
    contentMin: quarters(10, 20),
  };
}

const COLOR_FUNCTIONS = new Set(['rgb', 'rgba', 'hsl', 'hsla']);
// The tier rules' own lengths: rem, as the page gives its widths, and the row's width (cqi) to cap the panel by
const LENGTH_UNITS = new Set(['rem', 'cqi']);

describe('collapsiblePanelTiersCss', () => {
  const tiers = generatedTiers();
  const declarations = cssDeclarations(collapsiblePanelTiersCss(tiers));

  it('writes rules', () => {
    expect(declarations.length).toBeGreaterThan(0);
  });

  it('writes no colours or pixel values: every length is rem or the row width, every other value a token or keyword', () => {
    for (const declaration of declarations) {
      expect(declaration.hashColors).toEqual([]);
      expect(declaration.functions.filter((name) => COLOR_FUNCTIONS.has(name.toLowerCase()))).toEqual([]);

      for (const dimension of declaration.dimensions) {
        expect(LENGTH_UNITS).toContain(dimension.unit.toLowerCase());
      }
    }
  });

  it("selects only the parts marked with this set's key, inside a design-system root", () => {
    for (const declaration of declarations) {
      expect(declaration.selectorAttributes).toEqual(expect.arrayContaining(['data-ds', 'data-ds-tiers']));
    }
  });

  it("caps the open panel at the row's width less the content's minimum", () => {
    const caps = declarations.filter((declaration) => declaration.property === 'max-width');
    expect(caps).toHaveLength(1);
    expect(caps[0]?.dimensions).toEqual(expect.arrayContaining([{ value: String(tiers.contentMin), unit: 'rem' }]));
    expect(caps[0]?.dimensions.map((dimension) => dimension.unit)).toContain('cqi');
  });

  it('gives each set of widths its own rules', () => {
    const other = { ...tiers, railBelow: tiers.railBelow + 1 };
    expect(collapsiblePanelTiersCss(other)).not.toBe(collapsiblePanelTiersCss(tiers));
  });
});
