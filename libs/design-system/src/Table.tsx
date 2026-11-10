import { useId, type ReactNode } from 'react';
import { Cell, Column, Row, Table as AriaTable, TableBody, TableHeader } from 'react-aria-components';
import { focusRing, preferences } from './css.ts';
import { vars } from './generated/tokens.ts';
import { useStyles } from './styles.ts';

export interface TableColumn {
  id: string;
  label: string;
  /** Numbers are right-aligned so their digits line up. */
  numeric?: boolean;
}

export interface TableRow {
  id: string;
  /** Column id → cell content. */
  cells: Record<string, ReactNode>;
}

export interface TableProps {
  /** Shown above the table and used as its accessible name. */
  title: string;
  columns: TableColumn[];
  rows: TableRow[];
  /** Shown in the body when there are no rows. */
  emptyState?: ReactNode;
}

const table = '[data-ds] .ds-table';

export const tableCss = `${table} { width: 100%; border-collapse: collapse; font-family: ${vars['font.family.sans']}; font-size: ${vars['font.size.md']}; color: ${vars['theme.text']}; }
${table}-title { font-family: ${vars['font.family.sans']}; font-weight: ${vars['font.weight.medium']}; color: ${vars['theme.text']}; margin-bottom: ${vars['space.2']}; }
${table}-header { text-align: start; padding: ${vars['space.2']}; font-size: ${vars['font.size.sm']}; font-weight: ${vars['font.weight.medium']}; letter-spacing: 0.08em; text-transform: uppercase; color: ${vars['theme.text-muted']}; border-bottom: ${vars['border.width']} solid ${vars['theme.border']}; }
${table}-cell { padding: ${vars['space.2']}; }
${table}-row { border-bottom: ${vars['border.width']} solid ${vars['theme.border']}; }
${table}-row[data-hovered] { background: color-mix(in srgb, ${vars['theme.text']} 4%, transparent); }
${table}-header[data-numeric], ${table}-cell[data-numeric] { text-align: end; font-variant-numeric: tabular-nums; }
${table}-empty { padding: ${vars['space.3']}; color: ${vars['theme.text-muted']}; }
${focusRing(`${table}-row`)}
${focusRing(`${table}-cell`)}
${preferences(`${table}-row`)}`;

export function Table({ title, columns, rows, emptyState }: TableProps) {
  useStyles('table', tableCss);
  const titleId = useId();
  const numeric = (column: TableColumn) => (column.numeric ? { 'data-numeric': '' } : {});
  return (
    <div>
      {/* A visible label linked by id: react-aria's Table takes no <caption> child */}
      <div id={titleId} className="ds-table-title">
        {title}
      </div>
      <AriaTable aria-labelledby={titleId} className="ds-table">
        <TableHeader columns={columns}>
          {(column) => (
            <Column id={column.id} isRowHeader={column.id === columns[0]?.id} className="ds-table-header" {...numeric(column)}>
              {column.label}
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
    </div>
  );
}
