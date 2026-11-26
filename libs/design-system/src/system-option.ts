/**
 * One design-system option: `tools-design-tokens` generates it from the library's `tokens/<key>/` folder
 * (ADR 0092). Every option defines the token IDs components use, with its own values in light and dark.
 */
export interface DesignSystemOption {
  /** The option's folder name; the value of `data-ds-system`. */
  key: string;
  /** Shown in the host's picker (the resolver's `name`). */
  label: string;
  /** CSS custom properties for light and dark, scoped to roots that name this option. */
  tokensCss: string;
}
