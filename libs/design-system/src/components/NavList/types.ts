import type { ReactNode } from 'react';

export interface NavListItem {
  /**
   * Destination URL or route path for the link.
   * @example '/capstone/chat'
   */
  href: string;

  /**
   * Stable identifier for this navigation item.
   * @example 'chat'
   */
  id: string;

  /**
   * Visible link text and accessible name.
   * @example 'Chat'
   */
  label: string;

  /**
   * Optional per-item action button (such as delete) whose accessible name includes the item label.
   * With an icon, renders as an icon-only control that reveals on hover or focus.
   */
  action?: {
    label: string;
    onPress: () => void;
    icon?: ReactNode;
    isDisabled?: boolean;
  };

  /**
   * Marks this item as the currently active page (`aria-current="page"`).
   * @example true
   */
  current?: boolean;

  /**
   * Optional muted secondary line beneath the label (such as a timestamp), linked via `aria-describedby`.
   */
  description?: ReactNode;
}

export interface NavListProps {
  /**
   * Navigation items rendered as links inside the landmark.
   */
  items: NavListItem[];

  /**
   * Accessible name for the `<nav>` landmark.
   * @example 'Conversations'
   */
  label: string;

  /**
   * Layout direction: `vertical` renders raised cards; `horizontal` renders wrapping tab-style links.
   * Defaults to `'vertical'`.
   * @example 'horizontal'
   */
  orientation?: 'vertical' | 'horizontal';

  /**
   * Intercepts plain primary clicks for client-side routing while letting modifier clicks use browser navigation.
   */
  onNavigate?: (href: string) => void;

  /**
   * Preloads a route when the user hovers or focuses its link.
   */
  onPreload?: (href: string) => void;
}
