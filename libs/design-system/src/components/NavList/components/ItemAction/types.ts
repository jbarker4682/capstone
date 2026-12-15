import type { NavListItem } from '../../types.ts';

export interface ItemActionProps {
  /**
   * Secondary action configuration rendered alongside the navigation item.
   */
  action: NonNullable<NavListItem['action']>;

  /**
   * Visible label of the parent navigation item, used to build an accessible action name.
   * @example 'Quarterly budget'
   */
  itemLabel: string;
}
