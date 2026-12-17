import type { CSSProperties } from 'react';
import type { DESIGN_SYSTEMS } from './constants.ts';
import type { TokenId } from './generated/tokens.ts';

/**
 * One design-system option: `tools-design-tokens` generates it from the library's `tokens/<key>/` folder
 * (ADR 0092). Every option defines the token IDs components use, with its own values in light and dark.
 */
export interface DesignSystemOption {
  /**
   * The option's folder name and the `data-ds-system` attribute value used to select it.
   * @example 'capstone'
   */
  key: string;

  /**
   * Human-readable name displayed in the design-system picker (sourced from the token resolver's `name`).
   * @example 'Capstone'
   */
  label: string;

  /**
   * Generated CSS custom property definitions for light and dark themes scoped to roots selecting this option.
   * @example '[data-ds][data-ds-system="capstone"] { --ds-space-2: 0.5rem; }'
   */
  tokensCss: string;
}

/**
 * Registered design-system option key derived from `DESIGN_SYSTEMS`.
 * @example 'capstone'
 */
export type DesignSystemKey = keyof typeof DESIGN_SYSTEMS;

/**
 * A spacing token ID, the gap a layout primitive (`Stack`, `Column`) puts between its children.
 * @example 'space.3'
 */
export type SpaceToken = Extract<TokenId, `space.${string}`>;

/**
 * CSS custom property declarations (`--*`) for a style rule.
 * @example { '--chat-gutter': '3rem' }
 */
type CssCustomProperties = {
  readonly [property: `--${string}`]: string | number | undefined;
};

/**
 * Standard React CSS properties plus `--*` custom properties.
 * Mapped over `CSSProperties` so typos fail typechecking while remaining iterable without casts.
 * @example { display: 'flex', minHeight: 0, '--chat-gutter': '3rem' }
 */
type CssDeclarations = {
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

/**
 * Reference-counted `<style>` element entry tracked in the bundle's style registry.
 */
export interface Sheet {
  /**
   * The injected `<style>` element in `document.head`.
   */
  element: HTMLStyleElement;

  /**
   * Number of mounted components currently referencing this style sheet.
   * @example 1
   */
  users: number;
}
