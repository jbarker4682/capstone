import type { SampleColumn } from './types.ts';

export const PAGE_SIZE = 5;

// Dates and numbers in the reader's locale
const DAY_FORMAT = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
const MOMENT_FORMAT = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const MONEY_FORMAT = new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD' });
const COUNT_FORMAT = new Intl.NumberFormat();

export const COLUMNS: SampleColumn[] = [
  {
    id: 'name',
    label: 'Name',
    sortable: true,
    value: (row) => row.name,
    show: (row) => row.name,
  },
  {
    id: 'owner',
    label: 'Owner',
    sortable: true,
    value: (row) => row.owner,
    show: (row) => row.owner,
  },
  {
    id: 'status',
    label: 'Status',
    sortable: true,
    value: (row) => row.status,
    show: (row) => row.status,
  },
  {
    id: 'due',
    label: 'Due',
    sortable: true,
    value: (row) => row.due.getTime(),
    show: (row) => DAY_FORMAT.format(row.due),
  },
  {
    id: 'quantity',
    label: 'Quantity',
    numeric: true,
    sortable: true,
    value: (row) => row.quantity,
    show: (row) => COUNT_FORMAT.format(row.quantity),
  },
  {
    id: 'price',
    label: 'Price',
    numeric: true,
    sortable: true,
    value: (row) => row.price,
    show: (row) => MONEY_FORMAT.format(row.price),
  },
  {
    id: 'region',
    label: 'Region',
    sortable: true,
    value: (row) => row.region,
    show: (row) => row.region,
  },
  {
    id: 'createdAt',
    label: 'Created at',
    sortable: true,
    value: (row) => row.createdAt.getTime(),
    show: (row) => MOMENT_FORMAT.format(row.createdAt),
  },
  {
    id: 'createdBy',
    label: 'Created by',
    sortable: true,
    value: (row) => row.createdBy,
    show: (row) => row.createdBy,
  },
];
