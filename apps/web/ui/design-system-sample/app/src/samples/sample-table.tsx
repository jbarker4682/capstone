import { useState } from 'react';
import { Table, type TableColumn, type TableSort } from 'design-system';
import { mockRows, type MockRow } from './mock-rows.ts';

const PAGE_SIZE = 5;

// Dates and numbers in the reader's locale
const day = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
const moment = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const money = new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD' });
const count = new Intl.NumberFormat();

/** A column that sorts on the row's raw value and shows it formatted. */
interface SampleColumn extends TableColumn {
  value: (row: MockRow) => string | number;
  show: (row: MockRow) => string;
}

const COLUMNS: SampleColumn[] = [
  { id: 'name', label: 'Name', sortable: true, value: (row) => row.name, show: (row) => row.name },
  { id: 'owner', label: 'Owner', sortable: true, value: (row) => row.owner, show: (row) => row.owner },
  { id: 'status', label: 'Status', sortable: true, value: (row) => row.status, show: (row) => row.status },
  { id: 'due', label: 'Due', sortable: true, value: (row) => row.due.getTime(), show: (row) => day.format(row.due) },
  { id: 'quantity', label: 'Quantity', numeric: true, sortable: true, value: (row) => row.quantity, show: (row) => count.format(row.quantity) },
  { id: 'price', label: 'Price', numeric: true, sortable: true, value: (row) => row.price, show: (row) => money.format(row.price) },
  { id: 'region', label: 'Region', sortable: true, value: (row) => row.region, show: (row) => row.region },
  { id: 'createdAt', label: 'Created at', sortable: true, value: (row) => row.createdAt.getTime(), show: (row) => moment.format(row.createdAt) },
  { id: 'createdBy', label: 'Created by', sortable: true, value: (row) => row.createdBy, show: (row) => row.createdBy },
];

function compare(a: string | number, b: string | number): number {
  return typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b));
}

function matches(row: MockRow, query: string): boolean {
  return [row.name, row.owner, row.status].some((field) => field.toLocaleLowerCase().includes(query));
}

// The table only reports changes (ADR 0042), so the page owns the sort, filter, page and selection, as chat-page does
export function SampleTable() {
  const [sort, setSort] = useState<TableSort>({ column: 'due', direction: 'ascending' });
  const [filter, setFilter] = useState('');
  const [pageIndex, setPageIndex] = useState(0);
  const [selectedRowId, setSelectedRowId] = useState<string | undefined>('bravo');

  const query = filter.trim().toLocaleLowerCase();
  const shown = mockRows.filter((row) => matches(row, query));
  const column = COLUMNS.find(({ id }) => id === sort.column);
  const direction = sort.direction === 'ascending' ? 1 : -1;
  const sorted = column ? [...shown].sort((a, b) => direction * compare(column.value(a), column.value(b))) : shown;
  const rows = sorted.slice(pageIndex * PAGE_SIZE, (pageIndex + 1) * PAGE_SIZE).map((row) => ({
    id: row.id,
    cells: Object.fromEntries(COLUMNS.map(({ id, show }) => [id, show(row)])),
  }));

  return (
    <Table
      title={`Mock records, ${mockRows.length} rows`}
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
      page={{ index: pageIndex, size: PAGE_SIZE, total: sorted.length, unfiltered: mockRows.length }}
      onPageChange={setPageIndex}
      {...(selectedRowId === undefined ? {} : { selectedRowId })}
      onRowSelect={setSelectedRowId}
    />
  );
}
