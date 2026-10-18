import { axe } from 'tools-test-isolated';
import { userEvent } from 'tools-test-isolated/browser';
import { render } from 'tools-test-isolated/react';
import { DesignSystemRoot, Select } from '../../src/index.ts';

const items = [
  { id: 'apple', label: 'Apple' },
  { id: 'banana', label: 'Banana' },
];

describe.each(['light', 'dark'] as const)('Select (%s)', (theme) => {
  test('opens by keyboard inside the root, selects with Enter, and has no violations', async () => {
    const screen = await render(
      <DesignSystemRoot theme={theme}>
        <Select label="Fruit" items={items} />
      </DesignSystemRoot>,
    );
    const trigger = screen.getByRole('button', { name: /Fruit/ });
    await userEvent.tab();
    await expect.element(trigger).toHaveFocus();
    await userEvent.keyboard('{ArrowDown}');

    const listbox = screen.getByRole('listbox');
    await expect.element(listbox).toBeVisible();
    expect(listbox.element().closest('[data-ds-portal]')).not.toBeNull();
    expect(await axe(screen.container)).toHaveNoViolations();

    await userEvent.keyboard('{ArrowDown}');
    await userEvent.keyboard('{Enter}');
    await expect.element(listbox).not.toBeInTheDocument();
    await expect.element(trigger).toHaveTextContent('Banana');
  });
});
