import type { NavListItem } from 'design-system';

export const LIST: readonly Pick<NavListItem, 'id' | 'label'>[] = [
  { id: 'current', label: 'Current item' },
  { id: 'second', label: 'Second item' },
];

export const TABS: readonly Pick<NavListItem, 'id' | 'label'>[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'details', label: 'Details' },
  { id: 'history', label: 'History' },
];
