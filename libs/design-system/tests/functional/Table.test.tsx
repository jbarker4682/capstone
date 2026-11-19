import { useState } from 'react';
import { axe } from 'tools-test-isolated';
import { page, userEvent } from 'tools-test-isolated/browser';
import { render } from 'tools-test-isolated/react';
import { DesignSystemRoot, Table, type TableColumn, type TableRow, type Theme } from '../../src/index.ts';

const columns: TableColumn[] = [
  { id: 'description', label: 'Description' },
  { id: 'amount', label: 'Amount', numeric: true },
];

describe.each<Theme>(['light', 'dark'])('Table (%s)', (theme) => {
  test('is named by its title, with headers and right-aligned numbers', async () => {
    const screen = await render(
      <DesignSystemRoot theme={theme}>
        <Table title="Expenses" columns={columns} rows={[{ id: '1', cells: { description: 'Lunch', amount: '12.50' } }]} />
      </DesignSystemRoot>,
    );
    await expect.element(screen.getByRole('grid', { name: 'Expenses' })).toBeVisible();
    await expect.element(screen.getByRole('columnheader', { name: 'Amount' })).toBeVisible();
    await expect.element(screen.getByRole('rowheader', { name: 'Lunch' })).toBeVisible();
    const amount = screen.getByRole('gridcell', { name: '12.50' }).element();
    expect(['end', 'right']).toContain(getComputedStyle(amount).textAlign);
    expect(await axe(screen.container)).toHaveNoViolations();
  });

  test('shows the empty state when there are no rows', async () => {
    const screen = await render(
      <DesignSystemRoot theme={theme}>
        <Table title="Expenses" columns={columns} rows={[]} emptyState="No expenses yet" />
      </DesignSystemRoot>,
    );
    await expect.element(screen.getByText('No expenses yet')).toBeVisible();
    expect(await axe(screen.container)).toHaveNoViolations();
  });
});

describe.each<Theme>(['light', 'dark'])('Table controls (%s)', (theme) => {
  const sortable: TableColumn[] = columns.map((column) => ({ ...column, sortable: true }));
  const rows = [{ id: '1', cells: { description: 'Lunch', amount: '12.50' } }];

  test('reports a sort chosen from a header, and shows the given sort as aria-sort', async () => {
    const onSortChange = vi.fn();
    const screen = await render(
      <DesignSystemRoot theme={theme}>
        <Table title="Expenses" columns={sortable} rows={rows} sort={{ column: 'amount', direction: 'ascending' }} onSortChange={onSortChange} />
      </DesignSystemRoot>,
    );
    await expect.element(screen.getByRole('columnheader', { name: 'Amount' })).toHaveAttribute('aria-sort', 'ascending');
    await screen.getByRole('columnheader', { name: 'Description' }).click();
    expect(onSortChange).toHaveBeenCalledWith({ column: 'description', direction: 'ascending' });
    expect(await axe(screen.container)).toHaveNoViolations();
  });

  test('a column without sortable, or a table without onSortChange, offers no sort', async () => {
    const screen = await render(
      <DesignSystemRoot theme={theme}>
        <Table title="Expenses" columns={sortable} rows={rows} />
      </DesignSystemRoot>,
    );
    await expect.element(screen.getByRole('columnheader', { name: 'Amount' })).not.toHaveAttribute('aria-sort');
  });

  test('reports typing in the filter field, which is labelled after the table', async () => {
    const onFilterChange = vi.fn();
    const screen = await render(
      <DesignSystemRoot theme={theme}>
        <Table title="Expenses" columns={columns} rows={rows} filter="" onFilterChange={onFilterChange} />
      </DesignSystemRoot>,
    );
    await userEvent.type(screen.getByRole('textbox', { name: 'Filter Expenses' }), 'l');
    expect(onFilterChange).toHaveBeenLastCalledWith('l');
    expect(await axe(screen.container)).toHaveNoViolations();
  });

  test('shows the page range and reports the next and previous page, disabled at either end', async () => {
    const onPageChange = vi.fn();
    const screen = await render(
      <DesignSystemRoot theme={theme}>
        <Table title="Expenses" columns={columns} rows={rows} page={{ index: 0, size: 20, total: 57 }} onPageChange={onPageChange} />
      </DesignSystemRoot>,
    );
    await expect.element(screen.getByText('1-20 of 57')).toBeVisible();
    await expect.element(screen.getByRole('button', { name: 'Previous page' })).toBeDisabled();
    await screen.getByRole('button', { name: 'Next page' }).click();
    expect(onPageChange).toHaveBeenCalledWith(1);
    expect(await axe(screen.container)).toHaveNoViolations();
  });

  test('the last page shows its partial range and cannot go further', async () => {
    const screen = await render(
      <DesignSystemRoot theme={theme}>
        <Table title="Expenses" columns={columns} rows={rows} page={{ index: 2, size: 20, total: 57 }} onPageChange={() => {}} />
      </DesignSystemRoot>,
    );
    await expect.element(screen.getByText('41-57 of 57')).toBeVisible();
    await expect.element(screen.getByRole('button', { name: 'Next page' })).toBeDisabled();
  });
});

const detailRows: TableRow[] = [
  { id: 'r1', cells: { description: 'Lunch', amount: '12.50' } },
  { id: 'r2', cells: { description: 'Taxi', amount: '30.00' } },
];

// The caller owns the selection, as the chat page does; the details name the row they belong to
function SelectableTable({ theme, onRowSelect }: { theme: Theme; onRowSelect: (id: string | undefined) => void }) {
  const [selected, setSelected] = useState<string>();
  return (
    <DesignSystemRoot theme={theme}>
      <Table
        title="Expenses"
        columns={columns}
        rows={detailRows}
        {...(selected !== undefined && { selectedRowId: selected })}
        onRowSelect={(id) => {
          onRowSelect(id);
          setSelected(id);
        }}
        renderRowDetails={(id) => <p>Details of {id}</p>}
      />
    </DesignSystemRoot>
  );
}

describe.each<Theme>(['light', 'dark'])('Table row details (%s)', (theme) => {
  test('a click or the keyboard selects one row, which is marked selected and shows its details beside the table', async () => {
    const onRowSelect = vi.fn();
    const screen = await render(<SelectableTable theme={theme} onRowSelect={onRowSelect} />);
    const details = screen.getByRole('group', { name: 'Expenses: selected row' });
    await expect.element(details).toHaveTextContent('Select a row to see its details.');

    await screen.getByRole('rowheader', { name: 'Taxi' }).click();
    expect(onRowSelect).toHaveBeenLastCalledWith('r2');
    await expect.element(screen.getByRole('row', { name: /Taxi/ })).toHaveAttribute('aria-selected', 'true');
    await expect.element(details).toHaveTextContent('Details of r2');
    expect(await axe(screen.container)).toHaveNoViolations();

    // Toggle behavior: Space on the focused row clears it
    await userEvent.keyboard(' ');
    expect(onRowSelect).toHaveBeenLastCalledWith(undefined);
    await expect.element(details).toHaveTextContent('Select a row to see its details.');
  });

  test('without onRowSelect no row is selectable and no details panel is shown', async () => {
    const screen = await render(
      <DesignSystemRoot theme={theme}>
        <Table title="Expenses" columns={columns} rows={detailRows} />
      </DesignSystemRoot>,
    );
    await expect.element(screen.getByRole('row', { name: /Taxi/ })).not.toHaveAttribute('aria-selected');
    await expect.element(screen.getByRole('group', { name: 'Expenses: selected row' })).not.toBeInTheDocument();
  });
});

describe('Table row details layout', () => {
  test('sits to the right of the table when there is room, and under it on a narrow screen (WCAG 1.4.10)', async () => {
    const screen = await render(<SelectableTable theme="light" onRowSelect={() => undefined} />);
    const grid = screen.getByRole('grid', { name: 'Expenses' });
    const details = screen.getByRole('group', { name: 'Expenses: selected row' });

    await page.viewport(1280, 800);
    await vi.waitFor(() => expect(details.element().getBoundingClientRect().left).toBeGreaterThanOrEqual(grid.element().getBoundingClientRect().right));
    expect(await axe(screen.container)).toHaveNoViolations();

    await page.viewport(320, 800);
    await vi.waitFor(() => expect(details.element().getBoundingClientRect().top).toBeGreaterThanOrEqual(grid.element().getBoundingClientRect().bottom));
    expect(await axe(screen.container)).toHaveNoViolations();
  });
});
