import { useId, type ReactNode } from 'react';
import {
  Cell,
  Column,
  Row,
  Table as AriaTable,
  TableBody,
  TableHeader,
  type Selection,
  type SortDescriptor,
  type TableProps as AriaTableProps,
} from 'react-aria-components';
import { Button } from './Button.tsx';
import { focusRing, layer, preferences } from './css.ts';
import { vars } from './generated/tokens.ts';
import { useStyles } from './styles.ts';
import { TextField } from './TextField.tsx';

export interface TableColumn {
  id: string;
  label: string;
  /** Numbers are right-aligned so their digits line up. */
  numeric?: boolean;
  /** Values keep to one line (dates, amounts); without it a long value wraps, and the table scrolls sideways when needed. */
  nowrap?: boolean;
  /** The header becomes a sort control; the table only reports the choice through `onSortChange`. */
  sortable?: boolean;
}

export interface TableRow {
  id: string;
  /** Column id → cell content. */
  cells: Record<string, ReactNode>;
}

export interface TableSort {
  column: string;
  direction: 'ascending' | 'descending';
}

/** Which page is shown: `index` counts from 0, `total` is the number of rows across every page. */
export interface TablePage {
  index: number;
  size: number;
  total: number;
  /** The rows before the filter; above `total`, the count adds "(filtered from N)". */
  unfiltered?: number;
}

// Presentational (ADR 0042): every control reports a change and shows the value it is given; the caller owns the
// data, the sort, the filter text, and the page
export interface TableProps {
  /** Shown above the table and used as its accessible name. */
  title: string;
  columns: TableColumn[];
  rows: TableRow[];
  /** Shown in the body when there are no rows. */
  emptyState?: ReactNode;
  sort?: TableSort;
  onSortChange?(sort: TableSort): void;
  /** The filter text; with `onFilterChange`, a labelled filter field is shown above the table. */
  filter?: string;
  onFilterChange?(filter: string): void;
  /**
   * The shown range and record count under the table, e.g. "1-4 of 4 records"; with `onPageChange` and more than one
   * page, previous and next controls beside it.
   */
  page?: TablePage;
  onPageChange?(index: number): void;
  /** The selected row's id; with `onRowSelect`, one row at a time can be selected. */
  selectedRowId?: string;
  /** Reports the row the user selected, or `undefined` when they cleared it. */
  onRowSelect?(id: string | undefined): void;
  /**
   * The selected row's details, shown once a row is selected in a panel beside the table that moves under it when the
   * two don't fit side by side (WCAG 1.4.10 Reflow).
   */
  renderRowDetails?(id: string): ReactNode;
}

const table = '[data-ds] .ds-table';

// The table scrolls inside its own area, on the surface wherever it sits (a raised answer block too), so its rows keep
// their contrast pairs. The header row sticks to the area's top: separate borders, since a collapsed border is the
// table's and scrolls away from a sticky header; a scroll padding the header's height (its padding, line and border;
// 1lh at the area's size is a little more than its small text needs), so a row focused by arrowing up stops below it
// (WCAG 2.4.11); and at least 12rem, so a 400% zoom keeps room for a few rows (WCAG 1.4.10). Focus rings are drawn
// inside rows, cells and headers, so the area's edges do not clip them. Headers and `nowrap` values keep to one line,
// so a long text column wraps instead of crushing them, and the area scrolls sideways once the one-line columns alone
// are wider than it. The details panel shows only for a selected row: beside the table it is as tall as the table's
// column, up to the scroll area's own cap, and scrolls inside that
export const tableCss = `${table} { width: 100%; border-collapse: separate; border-spacing: 0; font-family: ${vars['font.family.sans']}; font-size: ${vars['font.size.md']}; color: ${vars['theme.text']}; }
${table}-title { font-family: ${vars['font.family.sans']}; font-weight: ${vars['font.weight.medium']}; color: ${vars['theme.text']}; margin-bottom: ${vars['space.2']}; }
${table}-filter { margin-bottom: ${vars['space.2']}; }
${table}-scroll { overflow: auto; max-height: max(12rem, 60dvh); scroll-padding-top: calc(1lh + 2 * ${vars['space.2']} + ${vars['border.width']}); background: ${vars['theme.surface']}; border: ${vars['border.width']} solid ${vars['theme.border']}; border-radius: ${vars['radius.md']}; }
${table}-header { position: sticky; top: 0; z-index: ${layer.inPage}; background: ${vars['theme.surface']}; text-align: start; padding: ${vars['space.2']}; font-size: ${vars['font.size.sm']}; font-weight: ${vars['font.weight.medium']}; letter-spacing: 0.08em; text-transform: uppercase; white-space: nowrap; color: ${vars['theme.text-muted']}; border-bottom: ${vars['border.width']} solid ${vars['theme.border']}; }
${table}-header[data-allows-sorting] { cursor: pointer; }
${table}-sort { margin-inline-start: ${vars['space.1']}; }
${table}-cell { padding: ${vars['space.2']}; border-bottom: ${vars['border.width']} solid ${vars['theme.border']}; }
${table}-cell[data-nowrap] { white-space: nowrap; }
${table}-row:last-child .ds-table-cell { border-bottom: 0; }
${table}-row[data-hovered] { background: color-mix(in srgb, ${vars['theme.text']} 4%, transparent); }
${table}-row[data-selected] { background: color-mix(in srgb, ${vars['theme.accent']} 12%, transparent); font-weight: ${vars['font.weight.medium']}; }
${table}-layout { display: flex; flex-wrap: wrap; align-items: stretch; gap: ${vars['space.4']}; }
${table}-main { flex: 1 1 32rem; min-width: 0; }
${table}-details { flex: 0 1 22rem; min-width: 0; max-height: max(12rem, 60dvh); overflow-y: auto; padding: ${vars['space.3']}; border: ${vars['border.width']} solid ${vars['theme.border']}; border-radius: ${vars['radius.md']}; background: ${vars['theme.surface']}; font-family: ${vars['font.family.sans']}; font-size: ${vars['font.size.sm']}; color: ${vars['theme.text']}; }
@media (forced-colors: active) { ${table}-row[data-selected] { background: Highlight; color: HighlightText; } }
${table}-header[data-numeric], ${table}-cell[data-numeric] { text-align: end; font-variant-numeric: tabular-nums; }
${table}-empty { padding: ${vars['space.3']}; color: ${vars['theme.text-muted']}; }
${table}-pager { display: flex; align-items: center; gap: ${vars['space.2']}; margin-top: ${vars['space.2']}; font-family: ${vars['font.family.sans']}; font-size: ${vars['font.size.sm']}; color: ${vars['theme.text-muted']}; }
${focusRing(`${table}-row`)}
${focusRing(`${table}-cell`)}
${focusRing(`${table}-header`)}
${table}-row[data-focus-visible], ${table}-cell[data-focus-visible], ${table}-header[data-focus-visible] { outline-offset: calc(-1 * ${vars['focus.width']}); }
${preferences(`${table}-row`)}
${preferences(`${table}-header`)}`;

/** The rows a page shows, as "1-20 of 57"; "0 of 0" when nothing matched. */
function pageRange({ index, size, total }: TablePage): string {
  if (total === 0) return '0 of 0';
  const first = index * size + 1;
  return `${first}-${Math.min(first + size - 1, total)} of ${total}`;
}

/** The range and what it counts, as "1-4 of 4 records", plus "(filtered from 9)" while the filter hides rows. */
function recordCount(page: TablePage): string {
  const noun = page.total === 1 ? 'record' : 'records';
  const filtered = page.unfiltered !== undefined && page.unfiltered > page.total ? ` (filtered from ${page.unfiltered})` : '';
  return `${pageRange(page)} ${noun}${filtered}`;
}

interface PagerProps {
  title: string;
  page: TablePage;
  onPageChange: ((index: number) => void) | undefined;
}

// A named group, not a navigation landmark: it belongs to its table, and a page can show many tables with one title
// (a chat's answers), while landmarks are the page's own areas, each named once (axe landmark-unique). Every table
// shows its count; the page buttons only when there is another page to go to
function Pager({ title, page, onPageChange }: PagerProps) {
  const lastPage = Math.max(0, Math.ceil(page.total / page.size) - 1);
  const turn = page.total > page.size ? onPageChange : undefined;
  return (
    <div role="group" aria-label={`${title} pages`} className="ds-table-pager">
      {turn && (
        <Button variant="secondary" isDisabled={page.index <= 0} onPress={() => turn(page.index - 1)}>
          Previous page
        </Button>
      )}
      <span>{recordCount(page)}</span>
      {turn && (
        <Button variant="secondary" isDisabled={page.index >= lastPage} onPress={() => turn(page.index + 1)}>
          Next page
        </Button>
      )}
    </div>
  );
}

function toSortDescriptor(sort: TableSort | undefined): SortDescriptor | undefined {
  return sort === undefined ? undefined : { column: sort.column, direction: sort.direction };
}

// Single selection reports one key; react-aria's 'all' cannot happen in single mode, so it reads as none
function selectedOf(keys: Selection): string | undefined {
  if (keys === 'all') return undefined;
  const [first] = keys;
  return first === undefined ? undefined : String(first);
}

export function Table({
  title,
  columns,
  rows,
  emptyState,
  sort,
  onSortChange,
  filter,
  onFilterChange,
  page,
  onPageChange,
  selectedRowId,
  onRowSelect,
  renderRowDetails,
}: TableProps) {
  useStyles('table', tableCss);
  const titleId = useId();
  // The column's layout hints, on its header and on each of its cells
  const hints = (column: TableColumn) => ({ ...(column.numeric && { 'data-numeric': '' }), ...(column.nowrap && { 'data-nowrap': '' }) });
  const sortDescriptor = toSortDescriptor(sort);
  // Toggle behavior (react-aria's default): click, Space, or Enter selects a row and again clears it
  const selection: Pick<AriaTableProps, 'selectionMode' | 'selectedKeys' | 'onSelectionChange'> =
    onRowSelect === undefined
      ? {}
      : {
          selectionMode: 'single',
          selectedKeys: selectedRowId === undefined ? [] : [selectedRowId],
          onSelectionChange: (keys) => onRowSelect(selectedOf(keys)),
        };
  const grid = (
    <>
      {onFilterChange && (
        <div className="ds-table-filter">
          <TextField label="Filter rows" value={filter ?? ''} onChange={onFilterChange} />
        </div>
      )}
      {/* A table wider than its column, or taller than its area, scrolls inside this box. No tab stop or landmark of
          its own: the grid and its cells take focus, react-aria scrolls the focused row or cell into view, and a
          region per table would repeat landmark names on a page with many tables (as the pager notes below) */}
      <div className="ds-table-scroll">
        <AriaTable
          aria-labelledby={titleId}
          className="ds-table"
          {...selection}
          {...(sortDescriptor !== undefined && { sortDescriptor })}
          {...(onSortChange && { onSortChange: (next: SortDescriptor) => onSortChange({ column: String(next.column), direction: next.direction }) })}
        >
          <TableHeader columns={columns}>
            {(column) => (
              <Column
                id={column.id}
                isRowHeader={column.id === columns[0]?.id}
                allowsSorting={column.sortable === true && onSortChange !== undefined}
                className="ds-table-header"
                {...hints(column)}
              >
                {({ allowsSorting, sortDirection }) => (
                  <>
                    {column.label}
                    {/* aria-sort on the header carries the direction; the arrow is only its picture */}
                    {allowsSorting && sortDirection !== undefined && (
                      <span aria-hidden="true" className="ds-table-sort">
                        {sortDirection === 'ascending' ? '▲' : '▼'}
                      </span>
                    )}
                  </>
                )}
              </Column>
            )}
          </TableHeader>
          <TableBody items={rows} renderEmptyState={() => <div className="ds-table-empty">{emptyState}</div>}>
            {(row) => (
              <Row id={row.id} columns={columns} className="ds-table-row">
                {(column) => (
                  <Cell className="ds-table-cell" {...hints(column)}>
                    {row.cells[column.id]}
                  </Cell>
                )}
              </Row>
            )}
          </TableBody>
        </AriaTable>
      </div>
      {page && <Pager title={title} page={page} onPageChange={onPageChange} />}
    </>
  );
  return (
    <div>
      {/* A visible label linked by id: react-aria's Table takes no <caption> child */}
      <div id={titleId} className="ds-table-title">
        {title}
      </div>
      {renderRowDetails === undefined ? (
        grid
      ) : (
        // Table first, then the panel: reading and focus order follow the visual order, side by side or stacked. The
        // layout wraps the table whether or not a row is selected, so selecting one never remounts the grid (and its focus)
        <div className="ds-table-layout">
          <div className="ds-table-main">{grid}</div>
          {/* A named group, not a region landmark, for the same reason as the pager */}
          {selectedRowId !== undefined && (
            <div role="group" aria-label={`${title}: selected row`} className="ds-table-details">
              {renderRowDetails(selectedRowId)}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
