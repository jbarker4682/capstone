import { type CssNode, type Declaration, generate, type List, parse, walk } from 'css-tree';

// One declaration of a style sheet, with what tests need to check it already taken apart by the parser, so a
// test never matches CSS text itself (issue #88)
export interface CssDeclaration {
  /** The rule's selector, generated from the parsed tree. */
  selector: string;
  /** Attribute names in the selector, e.g. `data-focus-visible` for `.x[data-focus-visible]`. */
  selectorAttributes: string[];
  property: string;
  /** The value, generated from the parsed tree. */
  value: string;
  /** Conditions of the enclosing `@media` rules, outermost first, e.g. `(prefers-reduced-motion: reduce)`. */
  conditions: string[];
  dimensions: { value: string; unit: string }[];
  /** Hex colours without the `#`, e.g. `0b5cad`. */
  hashColors: string[];
  /** Function names, e.g. `var`, `rgb`. */
  functions: string[];
  /** Custom properties the value reads through `var()`, e.g. `--ds-theme-focus`. */
  customProperties: string[];
}

function declarationOf(node: Declaration, selector: CssNode, conditions: string[]): CssDeclaration {
  const declaration: CssDeclaration = {
    selector: generate(selector),
    selectorAttributes: [],
    property: node.property,
    value: generate(node.value),
    conditions,
    dimensions: [],
    hashColors: [],
    functions: [],
    customProperties: [],
  };
  walk(selector, {
    visit: 'AttributeSelector',
    enter(attribute) {
      declaration.selectorAttributes.push(attribute.name.name);
    },
  });
  walk(node.value, (part) => {
    if (part.type === 'Dimension') {declaration.dimensions.push({ value: part.value, unit: part.unit });}
    if (part.type === 'Hash') {declaration.hashColors.push(part.value);}
    if (part.type === 'Function') {
      declaration.functions.push(part.name);
      const first = part.children.first;
      if (part.name === 'var' && first?.type === 'Identifier') {declaration.customProperties.push(first.name);}
    }
  });
  return declaration;
}

function collect(nodes: List<CssNode>, conditions: string[], found: CssDeclaration[]): void {
  for (const node of nodes) {
    if (node.type === 'Atrule' && node.block) {
      // Preludes stay raw so a condition reads as written, not as the parser's compact form
      const inner = node.name === 'media' && node.prelude?.type === 'Raw' ? [...conditions, node.prelude.value.trim()] : conditions;
      collect(node.block.children, inner, found);
    }
    if (node.type === 'Rule') {
      for (const child of node.block.children) {
        if (child.type === 'Declaration') {found.push(declarationOf(child, node.prelude, conditions));}
      }
    }
  }
}

/** Parses a style sheet and lists its declarations in source order. */
export function cssDeclarations(css: string): CssDeclaration[] {
  const sheet = parse(css, { parseAtrulePrelude: false });
  const found: CssDeclaration[] = [];
  if (sheet.type === 'StyleSheet') {collect(sheet.children, [], found);}
  return found;
}
