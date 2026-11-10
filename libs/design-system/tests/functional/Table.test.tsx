import { axe } from 'tools-test-isolated';
import { render } from 'tools-test-isolated/react';
import { DesignSystemRoot, Table, type TableColumn, type Theme } from '../../src/index.ts';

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
