import type { ReactNode } from 'react';

/** The open panel's widths, as rem lengths (e.g. `'13.75rem'`). */
interface PanelResize {
  /**
   * Initial width of the open resizable panel in `rem`.
   * @example '17.5rem'
   */
  initial: string;

  /**
   * Maximum width the user can resize the panel to in `rem`.
   * @example '26rem'
   */
  max: string;

  /**
   * Minimum width below which dragging collapses the panel to its rail.
   * @example '13.75rem'
   */
  min: string;
}

/** The widths, in rem, of the row holding the panel and its content, at which the panel changes form (see `tiers`). */
export interface CollapsiblePanelTiers {
  /**
   * The CSS container name the page gives that row (`container: <name> / inline-size`).
   * @example 'chat-layout'
   */
  readonly container: string;

  /**
   * Minimum width reserved for the sibling content area in `rem`; the open panel never grows past the row width minus this.
   * @example 24
   */
  readonly contentMin: number;

  /**
   * Row width in `rem` below which the rail is hidden as well and the page opens the drawer from its own control.
   * @example 32
   */
  readonly hiddenBelow: number;

  /**
   * Row width in `rem` below which the panel collapses to a drawer-opening rail.
   * @example 48
   */
  readonly railBelow: number;
}

export interface CollapsiblePanelProps {
  /**
   * Panel body rendered inside the expanded disclosure or modal drawer.
   */
  children: ReactNode;

  /**
   * Accessible name for the toggle button while the panel is open.
   * @example 'Hide chat history'
   */
  hideLabel: string;

  /**
   * Accessible landmark name for the side panel and drawer dialog.
   * @example 'Chat history'
   */
  label: string;

  /**
   * Accessible name for the toggle button while the panel is closed.
   * @example 'Show chat history'
   */
  showLabel: string;

  /**
   * Optional control rendered in the header bar after the toggle while the panel is open (such as a New Chat button).
   */
  action?: ReactNode;

  /**
   * Initial expanded state when uncontrolled.
   * Defaults to `true`.
   * @example false
   */
  defaultExpanded?: boolean;

  /**
   * Opens the panel as an overlay modal drawer at full height; while open, `action` and `children` render only inside the drawer.
   * @example true
   */
  drawerOpen?: boolean;

  /**
   * Optional visible `<h2>` heading placed beside the toggle in the open panel.
   * @example 'Conversations'
   */
  heading?: string;

  /**
   * Optional compact control shown under the toggle while collapsed or in the drawer rail; holds no duplicate ids or refs.
   */
  rail?: ReactNode;

  /**
   * Enables a draggable APG window splitter edge between `min` and `max` widths.
   */
  resizable?: PanelResize;

  /**
   * Adapts the panel to its container row width instead of the window size (`fullHeight`).
   */
  tiers?: CollapsiblePanelTiers;

  /**
   * Called when the rail button requests opening the drawer or when Escape, the backdrop, or the drawer toggle closes it.
   */
  onDrawerOpenChange?: (open: boolean) => void;
}

/** Shared resize state passed between `CollapsiblePanel`, `Separator`, and `useResize`. */
export interface Resizing {
  /**
   * Minimum and maximum allowed panel widths in `rem`.
   */
  bounds: { min: number; max: number };

  /**
   * Whether the panel is currently expanded.
   */
  expanded: boolean;

  /**
   * Current panel width in `rem`.
   */
  width: number;

  /**
   * Updates the expanded state when a resize crosses the minimum threshold or Enter toggles it.
   */
  setExpanded: (expanded: boolean) => void;

  /**
   * Updates the panel width in `rem`.
   */
  setWidth: (width: number) => void;
}

/** The attribute the tier rules select a panel's parts by; none without tiers. */
export interface TierMark {
  /**
   * Serialized tier key matching the generated `@container` rules.
   * @example 'chat-layout:48:32:24'
   */
  'data-ds-tiers'?: string;
}
