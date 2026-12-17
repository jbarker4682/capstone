import type { ReactNode } from 'react';

export interface DataTableColumn {
  /**
   * Stable identifier matching the key in each row's `cells` record.
   * @example 'amount'
   */
  id: string;

  /**
   * Visible header label rendered for this column.
   * @example 'Amount'
   */
  label: string;

  /**
   * Keeps cell values on a single line (for dates or amounts) so the table scrolls sideways instead of wrapping them.
   * @example true
   */
  nowrap?: boolean;

  /**
   * Right-aligns header and cell values with tabular numerals so digits align vertically.
   * @example true
   */
  numeric?: boolean;

  /**
   * Marks the column header as a sort control when `onSortChange` is provided.
   * @example true
   */
  sortable?: boolean;
}

export interface DataTableRow {
  /**
   * Map from column id to rendered cell content.
   */
  cells: Record<string, ReactNode>;

  /**
   * Stable row identifier reported on selection.
   * @example 'exp-42'
   */
  id: string;
}

export interface DataTableSort {
  /**
   * Identifier of the currently sorted column.
   * @example 'spentOn'
   */
  column: string;

  /**
   * Active sort direction for `column`.
   * @example 'descending'
   */
  direction: 'ascending' | 'descending';
}

/** Which page is shown: `index` counts from 0, `total` is the number of rows across every page. */
export interface DataTablePage {
  /**
   * Zero-based index of the current page.
   * @example 0
   */
  index: number;

  /**
   * Maximum number of rows displayed per page.
   * @example 20
   */
  size: number;

  /**
   * Total number of matching rows across all pages.
   * @example 57
   */
  total: number;

  /**
   * Optional total row count before filtering; when greater than `total`, appends `"(filtered from N)"`.
   * @example 120
   */
  unfiltered?: number;
}

// Presentational (ADR 0042): every control reports a change and shows the value it is given; the caller owns the
// data, the sort, the filter text, and the page
export interface DataTableProps {
  /**
   * Ordered column definitions rendered in the table header and rows.
   */
  columns: DataTableColumn[];

  /**
   * Row records rendered in the table body.
   */
  rows: DataTableRow[];

  /**
   * Visible heading shown above the table and linked as its accessible name.
   * @example 'Expenses'
   */
  title: string;

  /**
   * Content shown inside the table body when `rows` is empty.
   */
  emptyState?: ReactNode;

  /**
   * Controlled filter text; paired with `onFilterChange` to show a labelled filter field above the table.
   * @example 'coffee'
   */
  filter?: string;

  /**
   * Pagination summary rendered beneath the table; paired with `onPageChange` to show previous/next controls.
   */
  page?: DataTablePage;

  /**
   * Identifier of the currently selected row when single-row selection is active.
   * @example 'exp-42'
   */
  selectedRowId?: string;

  /**
   * Active sort column and direction displayed in the table header.
   */
  sort?: DataTableSort;

  /**
   * Callback invoked when the user edits the filter field text.
   */
  onFilterChange?: (filter: string) => void;

  /**
   * Callback invoked with the next zero-based page index when the user clicks Previous or Next.
   */
  onPageChange?: (index: number) => void;

  /**
   * Callback invoked with the selected row id, or `undefined` when selection is cleared.
   */
  onRowSelect?: (id: string | undefined) => void;

  /**
   * Callback invoked when the user changes sort column or direction.
   */
  onSortChange?: (sort: DataTableSort) => void;

  /**
   * Renders details for the selected row in a sibling panel that stacks beneath the table when space is tight (WCAG 1.4.10).
   */
  renderRowDetails?: (id: string) => ReactNode;
}
