import { useState } from 'react';
import { DataTable, type DataTableSort } from 'design-system';
import { COLUMNS, PAGE_SIZE } from './constants.ts';
import { compare } from './functions/compare.ts';
import { matches } from './functions/matches.ts';
import { MOCK_ROWS } from './mocks/constants.ts';

// The table only reports changes (ADR 0042), so the page owns the sort, filter, page and selection, as chat-page does
export function SampleTable() {
  const [sort, setSort] = useState<DataTableSort>({ column: 'due', direction: 'ascending' });
  const [filter, setFilter] = useState('');
  const [pageIndex, setPageIndex] = useState(0);
  const [selectedRowId, setSelectedRowId] = useState<string | undefined>('bravo');

  const query = filter.trim().toLocaleLowerCase();
  const shown = MOCK_ROWS.filter((row) => matches(row, query));
  const column = COLUMNS.find(({ id }) => id === sort.column);
  const direction =
    sort.direction === 'ascending'
      ? 1
      : -1;
  const sorted =
    column === undefined
      ? shown
      : [...shown].sort((a, b) => direction * compare(column.value(a), column.value(b)));
  const rows = sorted.slice(pageIndex * PAGE_SIZE, (pageIndex + 1) * PAGE_SIZE).map((row) => ({
    id: row.id,
    cells: Object.fromEntries(COLUMNS.map(({ id, show }) => [id, show(row)])),
  }));

  return (
    <DataTable
      title={`Mock records, ${MOCK_ROWS.length} rows`}
      columns={COLUMNS}
      rows={rows}
      emptyState="No rows match the filter."
      sort={sort}
      onSortChange={(next) => {
        setSort(next);
        setPageIndex(0);
      }}
      filter={filter}
      onFilterChange={(next) => {
        setFilter(next);
        setPageIndex(0);
      }}
      page={{ index: pageIndex, size: PAGE_SIZE, total: sorted.length, unfiltered: MOCK_ROWS.length }}
      onPageChange={setPageIndex}
      {...(selectedRowId === undefined ? {} : { selectedRowId })}
      onRowSelect={setSelectedRowId}
    />
  );
}
