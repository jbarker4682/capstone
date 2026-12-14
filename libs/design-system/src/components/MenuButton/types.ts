import type { ReactNode } from 'react';

export interface MenuButtonItem {
  /**
   * Stable identifier for this menu item.
   * @example 'sign-out'
   */
  id: string;

  /**
   * Visible text label shown in the menu list.
   * @example 'Sign out'
   */
  label: string;

  /**
   * Callback invoked when the user activates this menu item.
   */
  onAction: () => void;
}

export interface MenuButtonProps {
  /**
   * The selectable items rendered inside the popover menu.
   */
  items: readonly MenuButtonItem[];

  /**
   * The trigger button's visible content and accessible name.
   * @example 'Avery Collins'
   */
  label: ReactNode;

  /**
   * Optional group heading rendered above the menu items.
   * @example 'Signed in as avery.collins'
   */
  heading?: string;

  /**
   * Identifier of the currently selected item; when provided, renders radio-style single selection with a checkmark.
   * @example 'avery.collins'
   */
  selected?: string;
}
