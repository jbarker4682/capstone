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
import { focusRing, preferences } from './css.ts';
import { vars } from './generated/tokens.ts';
import { useStyles } from './styles.ts';
import { TextField } from './TextField.tsx';

export interface TableColumn {
  id: string;
  label: string;
  /** Numbers are right-aligned so their digits line up. */
  numeric?: boolean;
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
  /** With `onPageChange`, previous and next controls and the shown range are shown under the table. */
  page?: TablePage;
  onPageChange?(index: number): void;
  /** The selected row's id; with `onRowSelect`, one row at a time can be selected. */
  selectedRowId?: string;
  /** Reports the row the user selected, or `undefined` when they cleared it. */
  onRowSelect?(id: string | undefined): void;
  /**
   * The selected row's details, shown in a panel beside the table that moves under it when the two don't fit side by
   * side (WCAG 1.4.10 Reflow).
   */
  renderRowDetails?(id: string): ReactNode;
}

const table = '[data-ds] .ds-table';

export const tableCss = `${table} { width: 100%; border-collapse: collapse; font-family: ${vars['font.family.sans']}; font-size: ${vars['font.size.md']}; color: ${vars['theme.text']}; }
${table}-title { font-family: ${vars['font.family.sans']}; font-weight: ${vars['font.weight.medium']}; color: ${vars['theme.text']}; margin-bottom: ${vars['space.2']}; }
${table}-filter { margin-bottom: ${vars['space.2']}; }
${table}-header { text-align: start; padding: ${vars['space.2']}; font-size: ${vars['font.size.sm']}; font-weight: ${vars['font.weight.medium']}; letter-spacing: 0.08em; text-transform: uppercase; color: ${vars['theme.text-muted']}; border-bottom: ${vars['border.width']} solid ${vars['theme.border']}; }
${table}-header[data-allows-sorting] { cursor: pointer; }
${table}-sort { margin-inline-start: ${vars['space.1']}; }
${table}-cell { padding: ${vars['space.2']}; }
${table}-row { border-bottom: ${vars['border.width']} solid ${vars['theme.border']}; }
${table}-row[data-hovered] { background: color-mix(in srgb, ${vars['theme.text']} 4%, transparent); }
${table}-row[data-selected] { background: color-mix(in srgb, ${vars['theme.accent']} 12%, transparent); font-weight: ${vars['font.weight.medium']}; }
${table}-layout { display: flex; flex-wrap: wrap; align-items: flex-start; gap: ${vars['space.4']}; }
${table}-main { flex: 1 1 32rem; min-width: 0; }
${table}-details { flex: 0 1 22rem; min-width: 0; padding: ${vars['space.3']}; border: ${vars['border.width']} solid ${vars['theme.border']}; border-radius: ${vars['radius.md']}; font-family: ${vars['font.family.sans']}; font-size: ${vars['font.size.sm']}; color: ${vars['theme.text']}; }
${table}-details-hint { margin: 0; color: ${vars['theme.text-muted']}; }
@media (forced-colors: active) { ${table}-row[data-selected] { background: Highlight; color: HighlightText; } }
${table}-header[data-numeric], ${table}-cell[data-numeric] { text-align: end; font-variant-numeric: tabular-nums; }
${table}-empty { padding: ${vars['space.3']}; color: ${vars['theme.text-muted']}; }
${table}-pager { display: flex; align-items: center; gap: ${vars['space.2']}; margin-top: ${vars['space.2']}; font-family: ${vars['font.family.sans']}; font-size: ${vars['font.size.sm']}; color: ${vars['theme.text-muted']}; }
${focusRing(`${table}-row`)}
${focusRing(`${table}-cell`)}
${focusRing(`${table}-header`)}
${preferences(`${table}-row`)}
${preferences(`${table}-header`)}`;

/** The rows a page shows, as "1-20 of 57"; "0 of 0" when nothing matched. */
function pageRange({ index, size, total }: TablePage): string {
  if (total === 0) return '0 of 0';
  const first = index * size + 1;
  return `${first}-${Math.min(first + size - 1, total)} of ${total}`;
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
  const numeric = (column: TableColumn) => (column.numeric ? { 'data-numeric': '' } : {});
  const sortDescriptor = toSortDescriptor(sort);
  const lastPage = page === undefined ? 0 : Math.max(0, Math.ceil(page.total / page.size) - 1);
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
          <TextField label={`Filter ${title}`} value={filter ?? ''} onChange={onFilterChange} />
        </div>
      )}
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
              {...numeric(column)}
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
                <Cell className="ds-table-cell" {...numeric(column)}>
                  {row.cells[column.id]}
                </Cell>
              )}
            </Row>
          )}
        </TableBody>
      </AriaTable>
      {page && onPageChange && (
        // A named group, not a navigation landmark: it belongs to its table, and a page can show many tables with
        // one title (a chat's answers), while landmarks are the page's own areas, each named once (axe landmark-unique)
        <div role="group" aria-label={`${title} pages`} className="ds-table-pager">
          <Button variant="secondary" isDisabled={page.index <= 0} onPress={() => onPageChange(page.index - 1)}>
            Previous page
          </Button>
          <span>{pageRange(page)}</span>
          <Button variant="secondary" isDisabled={page.index >= lastPage} onPress={() => onPageChange(page.index + 1)}>
            Next page
          </Button>
        </div>
      )}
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
        // Table first, then the panel: reading and focus order follow the visual order, side by side or stacked
        <div className="ds-table-layout">
          <div className="ds-table-main">{grid}</div>
          {/* A named group, not a region landmark, for the same reason as the pager */}
          <div role="group" aria-label={`${title}: selected row`} className="ds-table-details">
            {/* Shown before any selection too, so the layout does not shift when the first row is picked */}
            {selectedRowId === undefined ? <p className="ds-table-details-hint">Select a row to see its details.</p> : renderRowDetails(selectedRowId)}
          </div>
        </div>
      )}
    </div>
  );
}
