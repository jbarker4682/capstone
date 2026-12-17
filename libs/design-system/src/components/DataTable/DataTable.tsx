import { useId } from 'react';
import {
  Cell,
  Column,
  Row,
  Table as AriaTable,
  TableBody,
  TableHeader,
  type SortDescriptor,
  type TableProps as AriaTableProps,
} from 'react-aria-components';
import { useStyles } from '../../hooks/use-styles.ts';
import { TextField } from '../TextField/TextField.tsx';
import { Pager } from './components/Pager/Pager.tsx';
import { selectedOf } from './functions/selected-of.ts';
import { toSortDescriptor } from './functions/to-sort-descriptor.ts';
import { DATA_TABLE_CSS } from './styles.ts';
import type { DataTableColumn, DataTableProps } from './types.ts';

export function DataTable({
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
}: DataTableProps) {
  useStyles('data-table', DATA_TABLE_CSS);
  const titleId = useId();

  // The column's layout hints, on its header and on each of its cells
  const hints = (column: DataTableColumn) => ({
    ...(column.numeric && { 'data-numeric': '' }),
    ...(column.nowrap && { 'data-nowrap': '' }),
  });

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
        <div className="ds-data-table-filter">
          <TextField label="Filter rows" value={filter ?? ''} onChange={onFilterChange} />
        </div>
      )}
      {/* A table wider than its column, or taller than its area, scrolls inside this box. No tab stop or landmark of
          its own: the grid and its cells take focus, react-aria scrolls the focused row or cell into view, and a
          region per table would repeat landmark names on a page with many tables (as the pager notes below) */}
      <div className="ds-data-table-scroll">
        <AriaTable
          aria-labelledby={titleId}
          className="ds-data-table"
          {...selection}
          {...(sortDescriptor !== undefined && { sortDescriptor })}
          {...(onSortChange && {
            onSortChange: (next: SortDescriptor) => onSortChange({ column: String(next.column), direction: next.direction }),
          })}
        >
          <TableHeader columns={columns}>
            {(column) => (
              <Column
                id={column.id}
                isRowHeader={column.id === columns[0]?.id}
                allowsSorting={column.sortable === true && onSortChange !== undefined}
                className="ds-data-table-header"
                {...hints(column)}
              >
                {({ allowsSorting, sortDirection }) => (
                  <>
                    {column.label}
                    {/* aria-sort on the header carries the direction; the arrow is only its picture */}
                    {allowsSorting && sortDirection !== undefined && (
                      <span aria-hidden="true" className="ds-data-table-sort">
                        {sortDirection === 'ascending' ? '▲' : '▼'}
                      </span>
                    )}
                  </>
                )}
              </Column>
            )}
          </TableHeader>
          <TableBody items={rows} renderEmptyState={() => <div className="ds-data-table-empty">{emptyState}</div>}>
            {(row) => (
              <Row id={row.id} columns={columns} className="ds-data-table-row">
                {(column) => (
                  <Cell className="ds-data-table-cell" {...hints(column)}>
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
      <div id={titleId} className="ds-data-table-title">
        {title}
      </div>
      {renderRowDetails === undefined ? (
        grid
      ) : (
        // Table first, then the panel: reading and focus order follow the visual order, side by side or stacked. The
        // layout wraps the table whether or not a row is selected, so selecting one never remounts the grid (and its focus)
        <div className="ds-data-table-layout">
          <div className="ds-data-table-main">{grid}</div>
          {/* A named group, not a region landmark, for the same reason as the pager */}
          {selectedRowId !== undefined && (
            <div role="group" aria-label={`${title}: selected row`} className="ds-data-table-details">
              {renderRowDetails(selectedRowId)}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
