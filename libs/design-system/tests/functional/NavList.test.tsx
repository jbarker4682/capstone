import { axe } from 'tools-test-isolated';
import { userEvent } from 'tools-test-isolated/browser';
import { render } from 'tools-test-isolated/react';
import { DesignSystemRoot, NavList, type NavListItem, type Theme } from '../../src/index.ts';

describe.each<Theme>(['light', 'dark'])('NavList (%s)', (theme) => {
  test('is a named landmark that marks the current page and names each action by its item', async () => {
    const onDelete = vi.fn();
    const items: NavListItem[] = [
      { id: 'a', href: '#a', label: 'Trip costs', current: true, action: { label: 'Delete', onPress: onDelete } },
      { id: 'b', href: '#b', label: 'Groceries' },
    ];
    const screen = await render(
      <DesignSystemRoot theme={theme}>
        <NavList label="Conversations" items={items} />
      </DesignSystemRoot>,
    );
    await expect.element(screen.getByRole('navigation', { name: 'Conversations' })).toBeVisible();
    const current = screen.getByRole('link', { name: 'Trip costs' });
    await expect.element(current).toHaveAttribute('aria-current', 'page');
    await expect.element(screen.getByRole('link', { name: 'Groceries' })).not.toHaveAttribute('aria-current');
    await userEvent.tab();
    await expect.element(current).toHaveFocus();
    expect(getComputedStyle(current.element()).outlineStyle).toBe('solid');
    await userEvent.tab();
    await expect.element(screen.getByRole('button', { name: 'Delete Trip costs' })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(await axe(screen.container)).toHaveNoViolations();
  });
});
