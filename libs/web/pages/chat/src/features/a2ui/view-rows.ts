import { formatCell, type CellValue, type DataTableColumn } from './format-value.ts';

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

// Decimals arrive as strings and are compared exactly from their digits, never through a JavaScript number
function compareDecimal(a: string, b: string): number {
  const negative = (text: string) => text.startsWith('-');
  if (negative(a) !== negative(b)) return negative(a) ? -1 : 1;
  const sign = negative(a) ? -1 : 1;
  const [aWhole = '', aFraction = ''] = a.replace(/^[-+]/, '').split('.');
  const [bWhole = '', bFraction = ''] = b.replace(/^[-+]/, '').split('.');
  const whole = (text: string) => text.replace(/^0+(?=\d)/, '');
  const [aw, bw] = [whole(aWhole), whole(bWhole)];
  if (aw.length !== bw.length) return sign * (aw.length - bw.length);
  if (aw !== bw) return sign * (aw < bw ? -1 : 1);
  const width = Math.max(aFraction.length, bFraction.length);
  const [af, bf] = [aFraction.padEnd(width, '0'), bFraction.padEnd(width, '0')];
  return af === bf ? 0 : sign * (af < bf ? -1 : 1);
}

/** Orders two values of a column by its type; a missing value sorts last either way. */
export function compareValues(column: DataTableColumn, a: CellValue | undefined, b: CellValue | undefined): number {
  const aMissing = a === undefined || a === null;
  const bMissing = b === undefined || b === null;
  if (aMissing || bMissing) return aMissing === bMissing ? 0 : aMissing ? 1 : -1;
  if (column.type === 'integer') return Number(a) - Number(b);
  if (column.type === 'decimal') return compareDecimal(String(a), String(b));
  // Dates and timestamps travel as ISO text, whose text order is their time order
  if (column.type === 'date' || column.type === 'timestamp') return String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0;
  return String(a).localeCompare(String(b));
}

/** The rows a client-mode table shows: filtered on the cells' shown text, sorted by column type, then paged. */
export function viewRows(rows: readonly BoundRow[], columns: readonly DataTableColumn[], view: RowView): ViewedRows {
  const needle = view.filter.trim().toLocaleLowerCase();
  const matched =
    needle === ''
      ? [...rows]
      : rows.filter((row) => columns.some((column) => formatCell(column, row[column.key], view.currency).toLocaleLowerCase().includes(needle)));
  const sortColumn = view.sort === undefined ? undefined : columns.find((column) => column.key === view.sort?.column);
  if (sortColumn !== undefined && view.sort !== undefined) {
    const factor = view.sort.direction === 'ascending' ? 1 : -1;
    const missingLast = (row: BoundRow) => row[sortColumn.key] === undefined || row[sortColumn.key] === null;
    matched.sort((a, b) => {
      // Missing values stay last in both directions
      if (missingLast(a) || missingLast(b)) return compareValues(sortColumn, a[sortColumn.key], b[sortColumn.key]);
      return factor * compareValues(sortColumn, a[sortColumn.key], b[sortColumn.key]);
    });
  }
  const lastPage = Math.max(0, Math.ceil(matched.length / view.pageSize) - 1);
  const pageIndex = Math.min(Math.max(0, view.pageIndex), lastPage);
  const start = pageIndex * view.pageSize;
  return { rows: matched.slice(start, start + view.pageSize), matched: matched.length, pageIndex };
}
