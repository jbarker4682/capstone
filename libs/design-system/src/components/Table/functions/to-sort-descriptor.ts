import type { SortDescriptor } from 'react-aria-components';
import type { TableSort } from '../types.ts';

export function toSortDescriptor(sort: TableSort | undefined): SortDescriptor | undefined {
  return sort === undefined ? undefined : { column: sort.column, direction: sort.direction };
}
