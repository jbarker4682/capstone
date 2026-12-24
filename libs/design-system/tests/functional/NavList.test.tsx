import { axe } from 'tools-test-isolated';
import { page, userEvent } from 'tools-test-isolated/browser';
import { render } from 'tools-test-isolated/react';
import { DesignSystemRoot, designSystems, isDesignSystemKey, NavList, TrashIcon, vars, type NavListItem, type Theme } from '../../src/index.ts';
import { FULL_HEIGHT } from '../../src/components/DesignSystemRoot/constants.ts';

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

  test('with onNavigate, a plain click hands the link to the page instead of loading it', async () => {
    const onNavigate = vi.fn();
    const before = window.location.href;
    const items: NavListItem[] = [{ id: 'a', href: '/capstone/chat/a', label: 'Trip costs' }];
    const screen = await render(
      <DesignSystemRoot theme={theme}>
        <NavList label="Conversations" items={items} onNavigate={onNavigate} />
      </DesignSystemRoot>,
    );
    const link = screen.getByRole('link', { name: 'Trip costs' });
    await expect.element(link).toHaveAttribute('href', '/capstone/chat/a');
    await link.click();
    expect(onNavigate).toHaveBeenCalledWith('/capstone/chat/a');
    expect(window.location.href).toBe(before);
    expect(await axe(screen.container)).toHaveNoViolations();
  });
});

describe.each<Theme>(['light', 'dark'])('NavList, preload (%s)', (theme) => {
  const item = (): NavListItem => ({ id: word(), href: `/${word()}`, label: word() });

  // The browser's pointer stays where an earlier test left it, so a link can be hovered as it renders: the test
  // checks what each hover and focus calls, not that nothing was called before
  test('with onPreload, hovering or focusing a link starts loading its page', async () => {
    const onPreload = vi.fn();
    const first = item();
    const second = item();
    const screen = await render(
      <DesignSystemRoot theme={theme}>
        <NavList label={word()} items={[first, second]} onNavigate={() => {}} onPreload={onPreload} orientation="horizontal" />
      </DesignSystemRoot>,
    );
    await screen.getByRole('link', { name: second.label }).hover();
    expect(onPreload).toHaveBeenLastCalledWith(second.href);
    await userEvent.tab();
    expect(onPreload).toHaveBeenLastCalledWith(first.href);
    expect(onPreload.mock.calls.every(([href]) => href === first.href || href === second.href)).toBe(true);
  });
});

// Generated labels: the list's forms work for any items, so no test leans on real names
const word = () => crypto.randomUUID().slice(0, 8);

describe.each<Theme>(['light', 'dark'])('NavList, horizontal (%s)', (theme) => {
  test('lays its links out in one row, marks the current one, and keeps each at least 44px high', async () => {
    const link = (current: boolean): NavListItem => ({ id: word(), href: `#${word()}`, label: word(), ...(current && { current }) });
    const items = [link(false), link(true), link(false)];
    const label = word();
    const screen = await render(
      <DesignSystemRoot theme={theme}>
        <NavList label={label} items={items} orientation="horizontal" />
      </DesignSystemRoot>,
    );
    await expect.element(screen.getByRole('navigation', { name: label })).toBeVisible();
    const boxes = items.map((item) => screen.getByRole('link', { name: item.label }).element().getBoundingClientRect());
    for (const item of items) {
      const shown = screen.getByRole('link', { name: item.label });
      await (item.current === true ? expect.element(shown).toHaveAttribute('aria-current', 'page') : expect.element(shown).not.toHaveAttribute('aria-current'));
    }
    expect(new Set(boxes.map((box) => box.top)).size).toBe(1);
    expect(boxes.map((box) => box.left)).toEqual([...boxes.map((box) => box.left)].sort((a, b) => a - b));
    for (const box of boxes) {expect(box.height).toBeGreaterThanOrEqual(44);}
    expect(await axe(screen.container)).toHaveNoViolations();
  });
});

describe.each<Theme>(['light', 'dark'])('NavList, icon actions (%s)', (theme) => {
  /** One item with an icon action, and the action button's expected name. */
  function iconItem(onPress: () => void, isDisabled: boolean): { item: NavListItem; name: string } {
    const actionLabel = word();
    const label = word();
    return {
      item: { id: word(), href: `#${word()}`, label, action: { label: actionLabel, onPress, icon: <TrashIcon />, ...(isDisabled && { isDisabled }) } },
      name: `${actionLabel} ${label}`,
    };
  }

  test('an icon action is a 44px button named by its action and item, reached by keyboard', async () => {
    const onPress = vi.fn();
    const first = iconItem(onPress, false);
    const second = iconItem(vi.fn(), false);
    const screen = await render(
      <DesignSystemRoot theme={theme}>
        <NavList label={word()} items={[first.item, second.item]} />
      </DesignSystemRoot>,
    );
    const button = screen.getByRole('button', { name: first.name });
    await expect.element(button).toHaveTextContent('');
    const box = button.element().getBoundingClientRect();
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
    await userEvent.tab();
    await userEvent.tab();
    await expect.element(button).toHaveFocus();
    // Focus within the item shows the button on a screen with hover too
    expect(getComputedStyle(button.element()).opacity).toBe('1');
    await userEvent.keyboard('{Enter}');
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(await axe(screen.container)).toHaveNoViolations();
  });

  test('a disabled icon action is disabled and skipped by the keyboard', async () => {
    const onPress = vi.fn();
    const first = iconItem(onPress, true);
    const second = iconItem(onPress, true);
    const screen = await render(
      <DesignSystemRoot theme={theme}>
        <NavList label={word()} items={[first.item, second.item]} />
      </DesignSystemRoot>,
    );
    await expect.element(screen.getByRole('button', { name: first.name })).toBeDisabled();
    await userEvent.tab();
    await userEvent.tab();
    await expect.element(screen.getByRole('link', { name: second.item.label })).toHaveFocus();
    expect(onPress).not.toHaveBeenCalled();
  });
});

describe.each<Theme>(['light', 'dark'])('NavList, vertical labels (%s)', (theme) => {
  // A label far longer than the list is wide, beside a one-word one
  const items = (): NavListItem[] => [
    { id: word(), href: `#${word()}`, label: word() },
    { id: word(), href: `#${word()}`, label: Array.from({ length: 12 }, word).join(' ') },
  ];

  let before = { width: 0, height: 0 };
  beforeEach(() => {
    before = { width: window.innerWidth, height: window.innerHeight };
  });
  afterEach(async () => {
    await page.viewport(before.width, before.height);
  });

  async function renderNarrowList(shown: NavListItem[]) {
    const screen = await render(
      <DesignSystemRoot theme={theme}>
        <div style={{ width: '12rem' }}>
          <NavList label={word()} items={shown} />
        </div>
      </DesignSystemRoot>,
    );
    const [short, long] = shown.map((item) => screen.getByRole('link', { name: item.label }).element());
    if (!short || !long) {throw new Error('the list did not render both links');}
    return { screen, short, long };
  }

  test("each link's label carries the full label as its title", async () => {
    const shown = items();
    const { screen } = await renderNarrowList(shown);
    for (const item of shown) {
      await expect.element(screen.getByRole('link', { name: item.label }).getByTitle(item.label)).toHaveTextContent(item.label);
    }
    expect(await axe(screen.container)).toHaveNoViolations();
  });

  test('on a full-height window a long label keeps to one line, cut short; on a smaller one it wraps (WCAG 1.4.10)', async () => {
    const shown = items();
    const { screen, short, long } = await renderNarrowList(shown);
    const [, longItem] = shown;
    if (!longItem) {throw new Error('the list has no long label');}
    const longLabel = screen.getByRole('link', { name: longItem.label }).getByTitle(longItem.label).element();

    await page.viewport(1280, 800);
    await vi.waitFor(() => expect(window.matchMedia(FULL_HEIGHT).matches).toBe(true));
    await vi.waitFor(() => expect(long.getBoundingClientRect().height).toBeCloseTo(short.getBoundingClientRect().height, 0));
    expect(longLabel.scrollWidth).toBeGreaterThan(longLabel.clientWidth);
    expect(await axe(screen.container)).toHaveNoViolations();

    await page.viewport(320, 800);
    await vi.waitFor(() => expect(window.matchMedia(FULL_HEIGHT).matches).toBe(false));
    await vi.waitFor(() => expect(long.getBoundingClientRect().height).toBeGreaterThan(short.getBoundingClientRect().height));
    expect(await axe(screen.container)).toHaveNoViolations();
  });

  test('a description sits under the label, the link keeps its label as its name and reads the description, the whole item is the link, and the label still cuts short', async () => {
    const shown = items().map((item, index) => ({ ...item, description: word(), ...(index === 0 && { current: true }) }));
    const screen = await render(
      <DesignSystemRoot theme={theme}>
        <div style={{ width: '12rem' }}>
          <NavList label={word()} items={shown} />
        </div>
        <div data-testid="probe" style={{ color: vars['theme.text-muted'] }} />
      </DesignSystemRoot>,
    );
    await page.viewport(1280, 800);
    await vi.waitFor(() => expect(window.matchMedia(FULL_HEIGHT).matches).toBe(true));
    for (const item of shown) {
      const link = screen.getByRole('link', { name: item.label, exact: true });
      await expect.element(link).toHaveAccessibleName(item.label);
      await expect.element(link).toHaveAccessibleDescription(item.description);
      const label = link.getByTitle(item.label).element();
      const description = document.getElementById(link.element().getAttribute('aria-describedby') ?? '');
      if (!description) {throw new Error('the link names no description');}
      expect(description.textContent).toBe(item.description);
      const box = description.getBoundingClientRect();
      expect(box.top).toBeGreaterThanOrEqual(label.getBoundingClientRect().bottom - 1);
      // A press on the description lands on the link
      expect(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)?.closest('a')).toBe(link.element());
      // Muted on a resting item; on the current item's tint, the item's text colour (muted text would fall under 4.5:1)
      const block = link.element().closest('li');
      if (!block) {throw new Error('a link is not in a list item');}
      // The pointer may rest on an item from an earlier test, and a hovered item is tinted too
      if (block.matches(':hover')) {continue;}
      const expected = item.current === true ? getComputedStyle(block).color : getComputedStyle(screen.getByTestId('probe').element()).color;
      expect(getComputedStyle(description).color).toBe(expected);
    }
    const [, longItem] = shown;
    if (!longItem) {throw new Error('the list has no long label');}
    const longLabel = screen.getByRole('link', { name: longItem.label, exact: true }).getByTitle(longItem.label).element();
    expect(longLabel.scrollWidth).toBeGreaterThan(longLabel.clientWidth);
    expect(await axe(screen.container)).toHaveNoViolations();
  });
});

const options = Object.keys(designSystems).filter(isDesignSystemKey);
const themes: Theme[] = ['light', 'dark'];

describe.each(options.flatMap((system) => themes.map((theme) => ({ system, theme }))))('NavList, vertical blocks ($system, $theme)', ({ system, theme }) => {
  // Expected values come from a probe styled with the tokens the blocks use
  const probe = (
    <div
      data-testid="probe"
      style={{ height: vars['space.3'], background: vars['theme.surface-raised'], color: vars['theme.accent'], fontWeight: vars['font.weight.medium'] }}
    />
  );

  async function renderList() {
    const link = (current: boolean): NavListItem => ({ id: word(), href: `#${word()}`, label: word(), ...(current && { current }) });
    const items = [link(false), link(true), link(false), link(false)];
    const screen = await render(
      <DesignSystemRoot system={system} theme={theme}>
        <NavList label={word()} items={items} />
        {probe}
      </DesignSystemRoot>,
    );
    const links = items.map((item) => screen.getByRole('link', { name: item.label }).element());
    const blocks = links.map((each) => {
      const block = each.closest('li');
      if (!block) {throw new Error('a link is not in a list item');}
      return block;
    });
    return { screen, items, links, blocks, expected: getComputedStyle(screen.getByTestId('probe').element()) };
  }

  test('each item is a raised block, space.3 from the next, with a link at least 44px tall', async () => {
    const { screen, items, links, blocks, expected } = await renderList();
    const gap = Number.parseFloat(expected.height);
    // The pointer may rest on an item from an earlier test, so only items it is not over are compared
    const resting = blocks.filter((block, index) => items[index]?.current !== true && !block.matches(':hover'));
    expect(resting.length).toBeGreaterThan(0);
    for (const block of resting) {expect(getComputedStyle(block).backgroundColor).toBe(expected.backgroundColor);}
    for (const [index, block] of blocks.slice(1).entries()) {
      const above = blocks[index]?.getBoundingClientRect();
      if (!above) {throw new Error('the list lost an item');}
      expect(block.getBoundingClientRect().top - above.bottom).toBeCloseTo(gap, 0);
    }
    for (const each of links) {expect(each.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);}
    expect(await axe(screen.container)).toHaveNoViolations();
  });

  test('the current item has the accent border and a medium-weight link with no underline, and keeps its tint while hovered', async () => {
    const { screen, items, links, blocks, expected } = await renderList();
    const index = items.findIndex((item) => item.current === true);
    const [currentItem, nextItem] = [items[index], items[index + 1]];
    const [block, nextBlock] = [blocks[index], blocks[index + 1]];
    const current = links[index];
    if (!currentItem || !nextItem || !block || !nextBlock || !current) {throw new Error('the list has no current item with one after it');}
    await expect.element(screen.getByRole('link', { name: currentItem.label })).toHaveAttribute('aria-current', 'page');
    const style = getComputedStyle(block);
    expect(style.borderTopStyle).toBe('solid');
    expect(style.borderTopColor).toBe(expected.color);
    expect(getComputedStyle(current).fontWeight).toBe(expected.fontWeight);
    expect(getComputedStyle(current).textDecorationLine).toBe('none');

    // Hovering another item tints it; the current item's own tint stays when it is hovered
    await screen.getByRole('link', { name: nextItem.label }).hover();
    expect(getComputedStyle(nextBlock).backgroundColor).not.toBe(expected.backgroundColor);
    const tint = getComputedStyle(block).backgroundColor;
    await screen.getByRole('link', { name: currentItem.label }).hover();
    expect(getComputedStyle(block).backgroundColor).toBe(tint);
  });
});
