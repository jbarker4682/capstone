import { Alert, DataTable, vars, type DataTableSort } from 'design-system';
import { useState } from 'react';
import type { A2UIDataTableResponse, Messages } from 'runtime-agnostic-chat-contracts';
import { z } from 'zod';
import { RowHistory, type LoadHistory } from '../../../history/RowHistory.tsx';
import { formatAsOf, valueKindOf } from '../../format-value.ts';
import { useFormatMessage } from '../../messages.ts';
import { TABLE_COLUMN_HINTS } from '../../table-column-hints.ts';
import { renderValue } from '../../value-renderers.tsx';
import { PAGE_SIZE, viewRows, type BoundRow } from '../../view-rows.ts';

const boundRows = z.array(z.record(z.string(), z.union([z.string(), z.number(), z.null()])));

/** The keys of the table's text, scoped as the owner's i18n design has them (#239). */
export const dataTableMessageKeys = {
  Components: {
    Chat: {
      A2ui: {
        DataTable: {
          Unshowable: 'components.chat.a2ui.dataTable.unshowable',
          Empty: 'components.chat.a2ui.dataTable.empty',
          AsOf: 'components.chat.a2ui.dataTable.asOf',
        },
      },
    },
  },
};

const KEYS = dataTableMessageKeys.Components.Chat.A2ui.DataTable;

/** The table's `en-US` text; `{asOf}` is when the data was read. */
export const dataTableMessages: Messages = {
  [KEYS.Unshowable]: "This table can't be shown.",
  [KEYS.Empty]: 'No rows matched your question.',
  [KEYS.AsOf]: 'Data as of {asOf}',
};

export interface A2UIDataTableViewProps {
  component: A2UIDataTableResponse;
  /** Its bound values, resolved by the surface: the rows, and when the data was read. */
  rows: unknown;
  boundAsOf: unknown;
  currency: string | undefined;
  /** The answer's `asOf`, when the component's own binding holds none. */
  asOf: string | null;
  /** Reads a row's edit history; without it, rows offer no details. */
  loadHistory?: LoadHistory | undefined;
}

/** The bound rows, or undefined when the data model holds something else. */
export function tableRows(bound: unknown): BoundRow[] | undefined {
  const parsed = boundRows.safeParse(bound);
  return parsed.success ? parsed.data : undefined;
}

/**
 * The dataset whose history the rows can show: the table's `historySource`, when every row carries its handle. A
 * summary's rows are groups, with no handle, and the service names no source for them (FR-007a).
 */
export function historySourceOf(component: Pick<A2UIDataTableViewProps['component'], 'historySource'>, rows: readonly BoundRow[]): string | undefined {
  const source = component.historySource;
  return source !== null && rows.length > 0 && rows.every((row) => typeof row['ref'] === 'string') ? source : undefined;
}

/** A client-mode table (ADR 0042): this container owns the sort, filter, page and selected row; `DataTable` only shows them. */
export function A2UIDataTableView({ component, rows: bound, boundAsOf, currency, asOf, loadHistory }: A2UIDataTableViewProps) {
  const format = useFormatMessage();
  const [sort, setSort] = useState<DataTableSort>();
  const [filter, setFilter] = useState('');
  const [pageIndex, setPageIndex] = useState(0);
  const [selected, setSelected] = useState<string>();
  const rows = tableRows(bound);
  // Only the affected component shows the error, never the host or the other answers (FR-009)
  if (rows === undefined) return <Alert tone="error">{format({ id: KEYS.Unshowable })}</Alert>;
  const view = viewRows(rows, component.columns, { sort, filter, pageIndex, pageSize: PAGE_SIZE, currency });
  const shownAsOf = typeof boundAsOf === 'string' ? boundAsOf : asOf;
  const source = loadHistory === undefined ? undefined : historySourceOf(component, rows);
  return (
    <div>
      <DataTable
        title={component.title}
        // Each column laid out, and each value shown, by its kind's entry (#349)
        columns={component.columns.map((column) => ({
          id: column.key,
          label: format(column.label),
          sortable: true,
          ...TABLE_COLUMN_HINTS[valueKindOf(column)],
        }))}
        rows={view.rows.map((row, index) => ({
          id: typeof row['ref'] === 'string' ? row['ref'] : `row-${view.pageIndex * PAGE_SIZE + index}`,
          cells: Object.fromEntries(component.columns.map((column) => [column.key, renderValue(column, row[column.key], currency)])),
        }))}
        emptyState={format({ id: KEYS.Empty })}
        {...(sort !== undefined && { sort })}
        onSortChange={(next) => {
          setSort(next);
          setPageIndex(0);
        }}
        filter={filter}
        onFilterChange={(next) => {
          setFilter(next);
          setPageIndex(0);
        }}
        // Every row the answer holds, so a filtered count says how many it was filtered from
        page={{ index: view.pageIndex, size: PAGE_SIZE, total: view.matched, unfiltered: rows.length }}
        onPageChange={setPageIndex}
        {...(source !== undefined &&
          loadHistory !== undefined && {
            ...(selected !== undefined && { selectedRowId: selected }),
            onRowSelect: setSelected,
            renderRowDetails: (ref: string) => (
              <RowHistory key={ref} historySource={source} rowRef={ref} loadHistory={loadHistory} columns={component.columns} currency={currency} />
            ),
          })}
      />
      {shownAsOf !== null && (
        <p style={{ color: vars['theme.text-muted'], fontSize: vars['font.size.sm'] }}>{format({ id: KEYS.AsOf }, { asOf: formatAsOf(shownAsOf) })}</p>
      )}
    </div>
  );
}
