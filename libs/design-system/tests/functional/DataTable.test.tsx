import { useState } from 'react';
import { axe } from 'tools-test-isolated';
import { page, userEvent } from 'tools-test-isolated/browser';
import { render } from 'tools-test-isolated/react';
import { DataTable, DesignSystemRoot, vars, type DataTableColumn, type DataTablePage, type DataTableRow, type Theme } from '../../src/index.ts';

const columns: DataTableColumn[] = [
  { id: 'description', label: 'Description' },
  { id: 'amount', label: 'Amount', numeric: true },
];

describe.each<Theme>(['light', 'dark'])('DataTable(%s)', (theme) => {
  test('is named by its title, with headers and right-aligned numbers', async () => {
    const screen = await render(
      <DesignSystemRoot theme={theme}>
        <DataTable title="Expenses" columns={columns} rows={[{ id: '1', cells: { description: 'Lunch', amount: '12.50' } }]} />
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
        <DataTable title="Expenses" columns={columns} rows={[]} emptyState="No expenses yet" />
      </DesignSystemRoot>,
    );
    await expect.element(screen.getByText('No expenses yet')).toBeVisible();
    expect(await axe(screen.container)).toHaveNoViolations();
  });
});

describe.each<Theme>(['light', 'dark'])('DataTablecontrols (%s)', (theme) => {
  const sortable: DataTableColumn[] = columns.map((column) => ({ ...column, sortable: true }));
  const rows = [{ id: '1', cells: { description: 'Lunch', amount: '12.50' } }];

  test('reports a sort chosen from a header, and shows the given sort as aria-sort', async () => {
    const onSortChange = vi.fn();
    const screen = await render(
      <DesignSystemRoot theme={theme}>
        <DataTable title="Expenses" columns={sortable} rows={rows} sort={{ column: 'amount', direction: 'ascending' }} onSortChange={onSortChange} />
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
        <DataTable title="Expenses" columns={sortable} rows={rows} />
      </DesignSystemRoot>,
    );
    await expect.element(screen.getByRole('columnheader', { name: 'Amount' })).not.toHaveAttribute('aria-sort');
  });

  test('reports typing in the filter field, labelled "Filter rows"', async () => {
    const onFilterChange = vi.fn();
    const screen = await render(
      <DesignSystemRoot theme={theme}>
        <DataTable title="Expenses" columns={columns} rows={rows} filter="" onFilterChange={onFilterChange} />
      </DesignSystemRoot>,
    );
    await userEvent.type(screen.getByRole('textbox', { name: 'Filter rows' }), 'l');
    expect(onFilterChange).toHaveBeenLastCalledWith('l');
    expect(await axe(screen.container)).toHaveNoViolations();
  });
});

// Generated labels and values: the count, the pager and the scroll area hold for any table
const word = () => crypto.randomUUID().slice(0, 8);

function generated(rowCount: number): { title: string; columns: DataTableColumn[]; rows: DataTableRow[] } {
  const shown: DataTableColumn[] = Array.from({ length: 3 }, () => ({ id: word(), label: word() }));
  const cells = () => Object.fromEntries(shown.map((column) => [column.id, word()]));
  return { title: word(), columns: shown, rows: Array.from({ length: rowCount }, () => ({ id: word(), cells: cells() })) };
}

describe.each<Theme>(['light', 'dark'])('DataTablecount and pager (%s)', (theme) => {
  /** A generated table showing `shownPage`, and its pager group's text (the text the e2e helpers read too). */
  async function renderCounted(rowCount: number, shownPage: DataTablePage, onPageChange?: (index: number) => void) {
    const { title, columns: shown, rows } = generated(rowCount);
    const screen = await render(
      <DesignSystemRoot theme={theme}>
        <DataTable title={title} columns={shown} rows={rows} page={shownPage} {...(onPageChange !== undefined && { onPageChange })} />
      </DesignSystemRoot>,
    );
    const pager = screen.getByRole('group', { name: `${title} pages` });
    return { screen, pager, text: () => pager.element().textContent };
  }

  test('one page shows the range and the count, and no page buttons', async () => {
    const { screen, pager, text } = await renderCounted(4, { index: 0, size: 20, total: 4 }, vi.fn());
    await expect.element(pager).toBeVisible();
    expect(text()).toBe('1-4 of 4 records');
    await expect.element(screen.getByRole('button', { name: 'Previous page' })).not.toBeInTheDocument();
    await expect.element(screen.getByRole('button', { name: 'Next page' })).not.toBeInTheDocument();
    expect(await axe(screen.container)).toHaveNoViolations();
  });

  test('many pages show the count between the page buttons, disabled at either end', async () => {
    const onPageChange = vi.fn();
    const first = await renderCounted(20, { index: 0, size: 20, total: 57 }, onPageChange);
    await expect.element(first.pager.getByText('1-20 of 57 records', { exact: true })).toBeVisible();
    await expect.element(first.screen.getByRole('button', { name: 'Previous page' })).toBeDisabled();
    await first.screen.getByRole('button', { name: 'Next page' }).click();
    expect(onPageChange).toHaveBeenCalledWith(1);
    expect(await axe(first.screen.container)).toHaveNoViolations();
    await first.screen.unmount();

    const last = await renderCounted(17, { index: 2, size: 20, total: 57 }, onPageChange);
    await expect.element(last.pager.getByText('41-57 of 57 records', { exact: true })).toBeVisible();
    await expect.element(last.screen.getByRole('button', { name: 'Next page' })).toBeDisabled();
  });

  test('without onPageChange the count still shows, with no page buttons', async () => {
    const { screen, text } = await renderCounted(20, { index: 0, size: 20, total: 57 });
    expect(text()).toBe('1-20 of 57 records');
    await expect.element(screen.getByRole('button', { name: 'Next page' })).not.toBeInTheDocument();
  });

  test('a filtered table says how many rows it was filtered from, and only while the filter hides some', async () => {
    const filtered = await renderCounted(3, { index: 0, size: 20, total: 3, unfiltered: 10 }, vi.fn());
    expect(filtered.text()).toBe('1-3 of 3 records (filtered from 10)');
    await filtered.screen.unmount();
    const all = await renderCounted(3, { index: 0, size: 20, total: 3, unfiltered: 3 }, vi.fn());
    expect(all.text()).toBe('1-3 of 3 records');
  });

  test('one record is singular, and an empty table counts none', async () => {
    const one = await renderCounted(1, { index: 0, size: 20, total: 1 }, vi.fn());
    expect(one.text()).toBe('1-1 of 1 record');
    await one.screen.unmount();
    const none = await renderCounted(0, { index: 0, size: 20, total: 0, unfiltered: 5 }, vi.fn());
    expect(none.text()).toBe('0 of 0 records (filtered from 5)');
  });
});

const detailRows: DataTableRow[] = [
  { id: 'r1', cells: { description: 'Lunch', amount: '12.50' } },
  { id: 'r2', cells: { description: 'Taxi', amount: '30.00' } },
];

// The caller owns the selection, as the chat page does; the details name the row they belong to
function SelectableTable({ theme, onRowSelect }: { theme: Theme; onRowSelect: (id: string | undefined) => void }) {
  const [selected, setSelected] = useState<string>();
  return (
    <DesignSystemRoot theme={theme}>
      <DataTable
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

describe.each<Theme>(['light', 'dark'])('DataTablerow details (%s)', (theme) => {
  test('a click or the keyboard selects one row, which is marked selected and shows its details beside the table; none show before', async () => {
    const onRowSelect = vi.fn();
    const screen = await render(<SelectableTable theme={theme} onRowSelect={onRowSelect} />);
    const details = screen.getByRole('group', { name: 'Expenses: selected row' });
    await expect.element(details).not.toBeInTheDocument();

    await screen.getByRole('rowheader', { name: 'Taxi' }).click();
    expect(onRowSelect).toHaveBeenLastCalledWith('r2');
    await expect.element(screen.getByRole('row', { name: /Taxi/ })).toHaveAttribute('aria-selected', 'true');
    await expect.element(details).toHaveTextContent('Details of r2');
    expect(await axe(screen.container)).toHaveNoViolations();

    // Toggle behavior: Space on the focused row clears it, and the details go with it; the row keeps focus
    await userEvent.keyboard(' ');
    expect(onRowSelect).toHaveBeenLastCalledWith(undefined);
    await expect.element(details).not.toBeInTheDocument();
    expect(document.activeElement?.closest('[role="row"]')?.textContent).toContain('Taxi');
  });

  test('without onRowSelect no row is selectable and no details panel is shown', async () => {
    const screen = await render(
      <DesignSystemRoot theme={theme}>
        <DataTable title="Expenses" columns={columns} rows={detailRows} />
      </DesignSystemRoot>,
    );
    await expect.element(screen.getByRole('row', { name: /Taxi/ })).not.toHaveAttribute('aria-selected');
    await expect.element(screen.getByRole('group', { name: 'Expenses: selected row' })).not.toBeInTheDocument();
  });
});

describe('DataTablerow details layout', () => {
  test('sits to the right of the table, as tall as its column, when there is room, and under it on a narrow screen (WCAG 1.4.10)', async () => {
    const screen = await render(<SelectableTable theme="light" onRowSelect={() => undefined} />);
    const grid = screen.getByRole('grid', { name: 'Expenses' });
    await screen.getByRole('rowheader', { name: 'Taxi' }).click();
    const details = screen.getByRole('group', { name: 'Expenses: selected row' });
    await expect.element(details).toBeVisible();

    await page.viewport(1280, 800);
    await vi.waitFor(() => expect(details.element().getBoundingClientRect().left).toBeGreaterThanOrEqual(grid.element().getBoundingClientRect().right));
    // The table's column (grid and record count) and the panel beside it share one height
    const main = details.element().previousElementSibling;
    if (!main) throw new Error('the details panel has no table before it');
    expect(details.element().getBoundingClientRect().height).toBeCloseTo(main.getBoundingClientRect().height, 0);
    expect(await axe(screen.container)).toHaveNoViolations();

    await page.viewport(320, 800);
    await vi.waitFor(() => expect(details.element().getBoundingClientRect().top).toBeGreaterThanOrEqual(grid.element().getBoundingClientRect().bottom));
    expect(await axe(screen.container)).toHaveNoViolations();
  });
});

/** The box the grid scrolls in, the `ds-data-table-scroll` wrapper around it. */
function scrollBoxOf(grid: Element): HTMLElement {
  const box = grid.closest('.ds-data-table-scroll');
  if (!(box instanceof HTMLElement)) throw new Error('the grid has no scroll box');
  return box;
}

describe('DataTablewidth', () => {
  // Generated labels and values: the scroll box must hold any table wider than its column, whatever it shows
  const word = () => crypto.randomUUID().slice(0, 8);

  test('a table wider than its box scrolls sideways inside the box, which stays within its column', async () => {
    const title = word();
    const wide: DataTableColumn[] = Array.from({ length: 12 }, () => ({ id: word(), label: `${word()} ${word()}` }));
    const rows: DataTableRow[] = Array.from({ length: 3 }, () => ({ id: word(), cells: Object.fromEntries(wide.map((column) => [column.id, `${word()} ${word()} ${word()}`])) }));
    const screen = await render(
      <DesignSystemRoot theme="light">
        <div style={{ width: '20rem' }} data-testid="column">
          <DataTable title={title} columns={wide} rows={rows} />
        </div>
      </DesignSystemRoot>,
    );
    const box = scrollBoxOf(screen.getByRole('grid', { name: title }).element());
    expect(box.scrollWidth).toBeGreaterThan(box.clientWidth);
    expect(box.getBoundingClientRect().right).toBeLessThanOrEqual(screen.getByTestId('column').element().getBoundingClientRect().right);
    // axe's scrollable-region-focusable passes because the grid inside takes focus; the box adds no tab stop
    expect(box.hasAttribute('tabindex')).toBe(false);
    expect(await axe(screen.container)).toHaveNoViolations();
  });

  test('headers and nowrap values keep to one line while a long text value wraps', async () => {
    const title = word();
    // A date-like value with spaces to break at under a header narrower than it, so only nowrap keeps it on one line;
    // and a long text under a multi-word header
    const shown: DataTableColumn[] = [
      { id: word(), label: word(), nowrap: true },
      { id: word(), label: `${word()} ${word()} ${word()}` },
    ];
    const [dateColumn, textColumn] = shown;
    if (!dateColumn || !textColumn) throw new Error('the table has fewer columns than it was given');
    const date = new Date().toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' });
    const text = Array.from({ length: 25 }, word).join(' ');
    expect(text.length).toBeGreaterThanOrEqual(200);
    const screen = await render(
      <DesignSystemRoot theme="light">
        <div style={{ width: '24rem' }}>
          <DataTable title={title} columns={shown} rows={[{ id: word(), cells: { [dateColumn.id]: date, [textColumn.id]: text } }]} />
        </div>
      </DesignSystemRoot>,
    );
    for (const column of shown) expect(linesOf(screen.getByRole('columnheader', { name: column.label }).element())).toBe(1);
    expect(linesOf(screen.getByRole('rowheader', { name: date }).element())).toBe(1);
    expect(linesOf(screen.getByRole('gridcell', { name: text }).element())).toBeGreaterThan(1);
    expect(await axe(screen.container)).toHaveNoViolations();
  });
});

/** The lines an element's text takes: one box per line, so the distinct tops of its text's boxes. */
function linesOf(element: Element): number {
  const range = document.createRange();
  range.selectNodeContents(element);
  return new Set([...range.getClientRects()].map((box) => Math.round(box.top))).size;
}

describe('DataTablescroll area', () => {
  // A window shorter than the long table, so its rows scroll inside the table's own area
  let before = { width: 0, height: 0 };
  beforeEach(async () => {
    before = { width: window.innerWidth, height: window.innerHeight };
    await page.viewport(1280, 600);
  });
  afterEach(async () => {
    await page.viewport(before.width, before.height);
  });

  async function renderLong() {
    const { title, columns: shown, rows } = generated(40);
    const screen = await render(
      <DesignSystemRoot theme="light">
        <DataTable title={title} columns={shown} rows={rows} />
        <div data-testid="probe" style={{ background: vars['theme.surface'], width: vars['border.width'] }} />
      </DesignSystemRoot>,
    );
    const [firstColumn] = shown;
    if (!firstColumn) throw new Error('the table has no columns');
    const box = scrollBoxOf(screen.getByRole('grid', { name: title }).element());
    const header = screen.getByRole('columnheader', { name: firstColumn.label }).element();
    return { screen, box, header, probe: screen.getByTestId('probe').element() };
  }

  /** The row holding focus, a row itself or one of its cells. */
  function focusedRow(): DOMRect {
    const row = document.activeElement?.closest('[role="row"]');
    if (!row) throw new Error('no row holds focus');
    return row.getBoundingClientRect();
  }

  test('a long table scrolls inside an area at most 60% of the window high, on the surface, its header row staying on top', async () => {
    const { screen, box, header, probe } = await renderLong();
    expect(box.getBoundingClientRect().height).toBeLessThanOrEqual(0.6 * window.innerHeight + 1);
    expect(box.scrollHeight).toBeGreaterThan(box.clientHeight);
    expect(getComputedStyle(box).backgroundColor).toBe(getComputedStyle(probe).backgroundColor);
    expect(await axe(screen.container)).toHaveNoViolations();

    box.scrollTop = box.scrollHeight;
    await vi.waitFor(() => expect(box.scrollTop).toBeGreaterThan(0));
    const areaTop = box.getBoundingClientRect().top + box.clientTop;
    expect(Math.abs(header.getBoundingClientRect().top - areaTop)).toBeLessThanOrEqual(1);
    // The header's own bottom border, still drawn under it while the rows scroll
    const headerStyle = getComputedStyle(header);
    expect(headerStyle.borderBottomStyle).toBe('solid');
    expect(Number.parseFloat(headerStyle.borderBottomWidth)).toBeCloseTo(probe.getBoundingClientRect().width, 0);
    expect(header.getBoundingClientRect().bottom).toBeGreaterThan(areaTop);
  });

  test('arrowing down past the visible rows scrolls the focused row into view; arrowing back up stops it below the header (WCAG 2.4.11)', async () => {
    const { box, header } = await renderLong();
    await userEvent.tab();
    for (let step = 0; step < 25; step += 1) await userEvent.keyboard('{ArrowDown}');
    await vi.waitFor(() => {
      expect(focusedRow().top).toBeGreaterThanOrEqual(header.getBoundingClientRect().bottom - 1);
      expect(focusedRow().bottom).toBeLessThanOrEqual(box.getBoundingClientRect().bottom + 1);
    });
    expect(box.scrollTop).toBeGreaterThan(0);

    for (let step = 0; step < 20; step += 1) await userEvent.keyboard('{ArrowUp}');
    await vi.waitFor(() => expect(focusedRow().top).toBeGreaterThanOrEqual(header.getBoundingClientRect().bottom - 1));
  });

  test("a focused row's and cell's rings are drawn inside them, so the area's edges do not clip them", async () => {
    await renderLong();
    await userEvent.tab();
    const ringOffset = () => {
      const focused = document.activeElement;
      if (!(focused instanceof HTMLElement)) throw new Error('nothing holds focus');
      return Number.parseFloat(getComputedStyle(focused).outlineOffset);
    };
    expect(ringOffset()).toBeLessThan(0);
    await userEvent.keyboard('{ArrowRight}');
    expect(document.activeElement?.getAttribute('role')).toMatch(/^(rowheader|gridcell)$/);
    expect(ringOffset()).toBeLessThan(0);
  });
});
