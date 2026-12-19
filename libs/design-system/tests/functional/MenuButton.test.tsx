import { axe } from 'tools-test-isolated';
import { userEvent } from 'tools-test-isolated/browser';
import { render } from 'tools-test-isolated/react';
import { DesignSystemRoot, MenuButton, type MenuButtonItem, type Theme } from '../../src/index.ts';

// Generated labels: the menu works for any trigger, heading and items
const word = () => crypto.randomUUID().slice(0, 8);

function item(): MenuButtonItem {
  return { id: word(), label: word(), onAction: vi.fn() };
}

describe.each<Theme>(['light', 'dark'])('MenuButton (%s)', (theme) => {
  test('a click opens the menu with its heading; choosing an item runs it, closes the menu and returns focus', async () => {
    const label = word();
    const heading = word();
    const first = item();
    const second = item();
    const screen = await render(
      <DesignSystemRoot theme={theme}>
        <MenuButton label={label} heading={heading} items={[first, second]} />
      </DesignSystemRoot>,
    );
    const trigger = screen.getByRole('button', { name: label });
    await expect.element(trigger).toHaveAttribute('aria-haspopup', 'true');
    await expect.element(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(trigger.element().getBoundingClientRect().height).toBeGreaterThanOrEqual(44);

    await trigger.click();
    await expect.element(screen.getByRole('menu')).toBeVisible();
    await expect.element(trigger).toHaveAttribute('aria-expanded', 'true');
    await expect.element(screen.getByText(heading)).toBeVisible();
    expect(await axe(document.body)).toHaveNoViolations();

    await screen.getByRole('menuitem', { name: second.label }).click();
    expect(second.onAction).toHaveBeenCalledTimes(1);
    expect(first.onAction).not.toHaveBeenCalled();
    await expect.element(screen.getByRole('menu')).not.toBeInTheDocument();
    await expect.element(trigger).toHaveFocus();
  });

  test('with a selected item, the items are radio items, only that one checked and marked; choosing another runs it', async () => {
    const label = word();
    const items = [item(), item(), item()];
    const [, current, other] = items;
    if (!current || !other) {throw new Error('fewer than three items');}
    const screen = await render(
      <DesignSystemRoot theme={theme}>
        <MenuButton label={label} heading={word()} items={items} selected={current.id} />
      </DesignSystemRoot>,
    );
    await screen.getByRole('button', { name: label }).click();
    await expect.element(screen.getByRole('menu')).toBeVisible();
    for (const each of items) {
      const radio = screen.getByRole('menuitemradio', { name: each.label, exact: true });
      await expect.element(radio).toHaveAttribute('aria-checked', String(each === current));
      // The check mark is the only drawing inside an item
      expect(radio.element().querySelector('svg') !== null).toBe(each === current);
    }
    expect(await axe(document.body)).toHaveNoViolations();

    await screen.getByRole('menuitemradio', { name: other.label, exact: true }).click();
    expect(other.onAction).toHaveBeenCalledTimes(1);
    for (const each of items.filter((candidate) => candidate !== other)) {expect(each.onAction).not.toHaveBeenCalled();}
    await expect.element(screen.getByRole('menu')).not.toBeInTheDocument();
  });

  test('without a selected item, the items are plain menu items with no check', async () => {
    const label = word();
    const items = [item(), item()];
    const screen = await render(
      <DesignSystemRoot theme={theme}>
        <MenuButton label={label} items={items} />
      </DesignSystemRoot>,
    );
    await screen.getByRole('button', { name: label }).click();
    for (const each of items) {
      const menuItem = screen.getByRole('menuitem', { name: each.label, exact: true });
      await expect.element(menuItem).not.toHaveAttribute('aria-checked');
      expect(menuItem.element().querySelector('svg')).toBeNull();
    }
  });

  test('its focus ring is drawn inside it, so a trigger flush with the window edge shows the whole ring', async () => {
    const label = word();
    const screen = await render(
      <DesignSystemRoot theme={theme}>
        <MenuButton label={label} items={[item()]} />
      </DesignSystemRoot>,
    );
    const trigger = screen.getByRole('button', { name: label });
    await userEvent.tab();
    await expect.element(trigger).toHaveFocus();
    const style = getComputedStyle(trigger.element());
    expect(style.outlineStyle).toBe('solid');
    expect(Number.parseFloat(style.outlineOffset)).toBeLessThan(0);
  });

  test('the keyboard opens it on the first item, moves with the arrows, and Escape closes it', async () => {
    const label = word();
    const first = item();
    const second = item();
    const screen = await render(
      <DesignSystemRoot theme={theme}>
        <MenuButton label={label} items={[first, second]} />
      </DesignSystemRoot>,
    );
    await userEvent.tab();
    await userEvent.keyboard('{ArrowDown}');
    await expect.element(screen.getByRole('menuitem', { name: first.label })).toHaveFocus();
    await userEvent.keyboard('{ArrowDown}');
    await expect.element(screen.getByRole('menuitem', { name: second.label })).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    await expect.element(screen.getByRole('menu')).not.toBeInTheDocument();
    await expect.element(screen.getByRole('button', { name: label })).toHaveFocus();
    expect(first.onAction).not.toHaveBeenCalled();
    expect(second.onAction).not.toHaveBeenCalled();
  });
});
