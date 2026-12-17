import type { SortDescriptor } from 'react-aria-components';
import type { DataTableSort } from '../types.ts';

export function toSortDescriptor(sort: DataTableSort | undefined): SortDescriptor | undefined {
  return sort === undefined ? undefined : { column: sort.column, direction: sort.direction };
}
