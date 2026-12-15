import type { NavListItem, NavListProps } from '../../types.ts';

export interface ItemProps extends Pick<NavListProps, 'onNavigate' | 'onPreload'> {
  /**
   * Navigation item definition rendered as one list entry.
   */
  item: NavListItem;
}
