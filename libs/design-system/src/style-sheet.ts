import type { CSSProperties } from 'react';

/**
 * CSS custom property declarations (`--*`) for a style rule.
 * @example { '--chat-gutter': '3rem' }
 */
export type CssCustomProperties = {
  readonly [property: `--${string}`]: string | number | undefined;
};

/**
 * Standard React CSS properties plus `--*` custom properties.
 * Mapped over `CSSProperties` so typos fail typechecking while remaining iterable without casts.
 * @example { display: 'flex', minHeight: 0, '--chat-gutter': '3rem' }
 */
export type CssDeclarations = {
  readonly [K in keyof CSSProperties]?: CSSProperties[K];
} & CssCustomProperties;

/**
 * A style sheet rule map passed to `styleSheet`.
 * Selector keys map to `CssDeclarations`; `@...` at-rule keys map to nested `StyleRules`.
 * @example { '[data-ds] .panel': { display: 'flex', minHeight: 0 } }
 */
export interface StyleRules {
  readonly [selectorOrAtRule: string]: CssDeclarations | StyleRules | undefined;
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Converts a camelCase CSS property name to kebab-case while preserving `--*` custom properties verbatim.
 * @example toCssPropertyName('minHeight') // 'min-height'
 */
function toCssPropertyName(property: string): string {
  if (property.startsWith('--')) {
    return property;
  }

  return property.replaceAll(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}

function serializeDeclarations(declarations: Readonly<Record<string, unknown>>): string {
  const parts: string[] = [];

  for (const [property, value] of Object.entries(declarations)) {
    if (typeof value === 'string' || typeof value === 'number') {
      parts.push(`${toCssPropertyName(property)}: ${String(value)};`);
    }
  }

  return parts.join(' ');
}

function serializeRecord(rules: Readonly<Record<string, unknown>>): string {
  const blocks: string[] = [];

  for (const [key, value] of Object.entries(rules)) {
    if (!isRecord(value)) {
      continue;
    }

    if (key.startsWith('@')) {
      const inner = serializeRecord(value);

      if (inner.length > 0) {
        blocks.push(`${key} {\n${inner}\n}`);
      }
    } else {
      const declarations = serializeDeclarations(value);

      if (declarations.length > 0) {
        blocks.push(`${key} { ${declarations} }`);
      }
    }
  }

  return blocks.join('\n');
}

/**
 * Serializes a typed `StyleRules` object into CSS text suitable for `useStyles(id, css)`.
 * Supports standard `CSSProperties`, `--*` custom properties, and nested `@...` at-rules such as `@container` and `@media`.
 * Numeric values serialize verbatim without appending `px`, keeping design tokens and `rem` lengths explicit.
 * @example styleSheet({ '[data-ds] .row': { display: 'flex', minHeight: 0 } })
 */
export function styleSheet(rules: StyleRules): string {
  return serializeRecord(rules);
}
