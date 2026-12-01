import { formatCell, type CellValue, type DataTableColumn } from './format-value.ts';
import { compareValues } from './value-comparators.ts';

/** One bound row: its handle when it is a record (`ref`), and its values by column key. */
export type BoundRow = Readonly<Record<string, CellValue>>;

export interface RowSort {
  readonly column: string;
  readonly direction: 'ascending' | 'descending';
}

export interface RowView {
  readonly sort?: RowSort | undefined;
  readonly filter: string;
  /** Counts from 0. */
  readonly pageIndex: number;
  readonly pageSize: number;
  readonly currency: string | undefined;
}

export interface ViewedRows {
  /** The rows of the shown page, in order. */
  readonly rows: readonly BoundRow[];
  /** How many rows matched the filter, across every page. */
  readonly matched: number;
  /** The page shown, moved back when the filter left fewer pages. */
  readonly pageIndex: number;
}

/** Client-mode page size (contracts/a2ui-catalog.md: client mode up to TABLE_ROW_LIMIT rows). */
export const PAGE_SIZE = 20;

/** The rows a client-mode table shows: filtered on the cells' shown text, sorted by the column's kind, then paged. */
export function viewRows(rows: readonly BoundRow[], columns: readonly DataTableColumn[], view: RowView): ViewedRows {
  const needle = view.filter.trim().toLocaleLowerCase();
  const matched =
    needle === ''
      ? [...rows]
      : rows.filter((row) => columns.some((column) => formatCell(column, row[column.key], view.currency).toLocaleLowerCase().includes(needle)));
  const sortColumn = view.sort === undefined ? undefined : columns.find((column) => column.key === view.sort?.column);
  if (sortColumn !== undefined && view.sort !== undefined) {
    // The column's kind orders the rows; missing values stay last in both directions
    const direction = view.sort.direction === 'ascending' ? 1 : -1;
    matched.sort((a, b) => compareValues(sortColumn, a[sortColumn.key], b[sortColumn.key], direction));
  }
  const lastPage = Math.max(0, Math.ceil(matched.length / view.pageSize) - 1);
  const pageIndex = Math.min(Math.max(0, view.pageIndex), lastPage);
  const start = pageIndex * view.pageSize;
  return { rows: matched.slice(start, start + view.pageSize), matched: matched.length, pageIndex };
}
