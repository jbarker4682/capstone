import type { DataTablePage } from '../../types.ts';

export interface PagerProps {
  /**
   * Pagination window metadata shown in the pager summary and navigation controls.
   */
  page: DataTablePage;

  /**
   * DataTable title used to label the pagination control group.
   * @example 'Expenses'
   */
  title: string;

  /**
   * Called with the zero-based target page index when the user navigates pages.
   * @example (index) => setPageIndex(index)
   */
  onPageChange: ((index: number) => void) | undefined;
}
