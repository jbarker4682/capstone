import { createMemoryHistory, createRootRoute, createRouter, RouterProvider, useRouterState } from '@tanstack/react-router';
import type { MicroFrontendModule, MountProps } from 'federation-core';
import type { ReactNode } from 'react';
import { axe } from 'tools-test-isolated';
import { page, userEvent } from 'tools-test-isolated/browser';
import { randomSource } from 'tools-test-isolated/generate';
import { render } from 'tools-test-isolated/react';
import type { AccountMenu } from '../../src/sign-in/sign-in.ts';
import { Slot } from '../../src/components/Slot/Slot.tsx';
import { Frame } from '../../src/views/frame.tsx';

// Frame and Slot use the router (Link, useNavigate), so each renders inside a memory-history router
async function inRouter(element: ReactNode) {
  const rootRoute = createRootRoute({ component: () => element });
  const router = createRouter({ routeTree: rootRoute, history: createMemoryHistory({ initialEntries: ['/capstone'] }) });
  await router.load();
  return render(<RouterProvider router={router} />);
}

describe.each([1, 2, 3])('Frame (seed %i)', (seed) => {
  const random = randomSource(seed);
  const person = { firstName: random.word(3, 8), lastName: random.word(3, 8), login: `${random.word(3, 6)}.${random.word(3, 6)}`, title: random.word(3, 8) };
  const entries = Array.from({ length: random.int(2, 4) }, (_, index) => {
    const slug = `${random.word(3, 8)}${index}`;
    return { id: slug, name: `${random.word(3, 8)} ${index}`, path: `/capstone/${slug}`, location: `https://cdn.test/${slug}/` };
  });

  // A menu as a sign-in option gives it: generated heading and items, so the frame is shown to name none of its own
  function menuOf() {
    const items = Array.from({ length: random.int(1, 3) }, (_, index) => ({ id: `${random.word(3, 8)}${index}`, label: `${random.word(3, 8)} ${index}`, onAction: vi.fn() }));
    return { heading: random.word(3, 12), items };
  }

  // The frame as the host's root view renders it: the shown entry follows the address
  async function inHost(start: string, account: { person?: typeof person; menu?: AccountMenu } = {}) {
    const rootRoute = createRootRoute({
      component: function Root() {
        const pathname = useRouterState({ select: (state) => state.location.pathname });
        const shown = entries.find((entry) => entry.path === pathname);
        return (
          <Frame entries={entries} overrides={[]} viewKey={shown ? `remote:${shown.id}` : 'home'} {...account}>
            <p>workspace</p>
          </Frame>
        );
      },
    });
    const router = createRouter({ routeTree: rootRoute, history: createMemoryHistory({ initialEntries: [start] }) });
    await router.load();
    return { router, screen: await render(<RouterProvider router={router} />) };
  }

  test('shows who is signed in as a name menu with the heading and items it is given; an item runs its own action', async () => {
    const menu = menuOf();
    const { screen } = await inHost('/capstone', { person, menu });
    const trigger = screen.getByRole('banner').getByRole('button', { name: `${person.firstName} ${person.lastName} · ${person.title}`, exact: true });
    await expect.element(trigger).toHaveAttribute('aria-haspopup', 'true');
    await trigger.click();
    await expect.element(screen.getByText(menu.heading, { exact: true })).toBeVisible();
    expect(screen.getByRole('menuitem').all().map((menuItem) => menuItem.element().textContent)).toEqual(menu.items.map((each) => each.label));
    expect(await axe(document.body)).toHaveNoViolations();
    const chosen = random.pick(menu.items);
    await screen.getByRole('menuitem', { name: chosen.label, exact: true }).click();
    for (const each of menu.items) {expect(each.onAction).toHaveBeenCalledTimes(each === chosen ? 1 : 0);}
  });

  test('a menu with a selected item shows that item checked and the others not', async () => {
    const menu = menuOf();
    const selected = random.pick(menu.items);
    const { screen } = await inHost('/capstone', { person, menu: { ...menu, selected: selected.id } });
    await screen.getByRole('banner').getByRole('button').click();
    for (const each of menu.items) {
      await expect.element(screen.getByRole('menuitemradio', { name: each.label, exact: true })).toHaveAttribute('aria-checked', String(each === selected));
    }
    expect(await axe(document.body)).toHaveNoViolations();
  });

  test('the header holds only the entry tabs and the name menu: no site link, no design-system picker', async () => {
    const [shown] = entries;
    if (!shown) {throw new Error('no entries');}
    const { screen } = await inHost(shown.path, { person, menu: menuOf() });
    const header = screen.getByRole('banner');
    expect(header.getByRole('link').all().map((link) => link.element().textContent)).toEqual(entries.map((entry) => entry.name));
    expect(header.getByRole('button').all()).toHaveLength(1);
    expect(screen.getByRole('combobox').query()).toBeNull();
  });

  test('a tab per entry in registry order, the shown one current; a click routes on the client and moves focus to main', async () => {
    const [shown, next] = entries;
    if (!shown || !next) {throw new Error('fewer than two entries');}
    const { router, screen } = await inHost(shown.path);
    const nav = screen.getByRole('navigation', { name: 'Workspace' });
    for (const entry of entries) {await expect.element(nav.getByRole('link', { name: entry.name })).toHaveAttribute('href', entry.path);}
    await expect.element(nav.getByRole('link', { name: shown.name })).toHaveAttribute('aria-current', 'page');
    await expect.element(nav.getByRole('link', { name: next.name })).not.toHaveAttribute('aria-current');
    await nav.getByRole('link', { name: next.name }).click();
    await expect.poll(() => router.state.location.pathname).toBe(next.path);
    await expect.element(nav.getByRole('link', { name: next.name })).toHaveAttribute('aria-current', 'page');
    await expect.element(screen.getByRole('main')).toHaveFocus();
    expect(await axe(screen.container)).toHaveNoViolations();
  });

  test('without sign-in, shows no name menu', async () => {
    const { screen } = await inHost('/capstone');
    await expect.element(screen.getByText('workspace')).toBeVisible();
    expect(screen.getByRole('banner').getByRole('button').all()).toHaveLength(0);
    expect(screen.getByText(person.login, { exact: false }).query()).toBeNull();
  });
});

describe('Frame on a full-height window', () => {
  const random = randomSource(4);
  const entries = Array.from({ length: 2 }, (_, index) => {
    const slug = `${random.word(3, 8)}${index}`;
    return { id: slug, name: `${random.word(3, 8)} ${index}`, path: `/capstone/${slug}`, location: `https://cdn.test/${slug}/` };
  });

  // 1280 by 800 is inside the design system's full-height window size, where the page root is the window's height
  let before = { width: 0, height: 0 };
  beforeEach(async () => {
    before = { width: window.innerWidth, height: window.innerHeight };
    await page.viewport(1280, 800);
    await vi.waitFor(() => expect(window.innerWidth).toBe(1280));
  });
  afterEach(async () => {
    await page.viewport(before.width, before.height);
  });

  function inFrame(children: ReactNode) {
    return inRouter(
      <Frame entries={entries} overrides={[]} viewKey="home">
        {children}
      </Frame>,
    );
  }

  test('main fills the space under the header, down to the bottom of the window', async () => {
    const screen = await inFrame(<p>{random.word(3, 8)}</p>);
    const header = screen.getByRole('banner').element();
    const main = screen.getByRole('main').element();
    await vi.waitFor(() => expect(main.getBoundingClientRect().bottom).toBeCloseTo(window.innerHeight, 0));
    expect(main.getBoundingClientRect().top).toBeCloseTo(header.getBoundingClientRect().bottom, 0);
    expect(await axe(screen.container)).toHaveNoViolations();
  });

  test('a page taller than the window scrolls inside main, while the header stays at the top', async () => {
    const lines = Array.from({ length: 80 }, (_, index) => <p key={index}>{random.word(3, 8)}</p>);
    const screen = await inFrame(lines);
    const header = screen.getByRole('banner').element();
    const main = screen.getByRole('main');
    await vi.waitFor(() => expect(main.element().scrollHeight).toBeGreaterThan(main.element().clientHeight));
    // The window itself does not scroll: main does
    expect(document.documentElement.scrollHeight).toBeLessThanOrEqual(window.innerHeight);
    const headerTop = header.getBoundingClientRect().top;

    await userEvent.wheel(main, { delta: { y: window.innerHeight } });
    await expect.poll(() => main.element().scrollTop).toBeGreaterThan(0);
    expect(header.getBoundingClientRect().top).toBe(headerTop);
    expect(main.element().getBoundingClientRect().bottom).toBeCloseTo(window.innerHeight, 0);
  });

  test("the name menu's avatar has the same space above it, below it to the header's border, and after the caret to the header's edge", async () => {
    const person = { firstName: random.word(3, 8), lastName: random.word(3, 8), login: random.word(3, 8), title: random.word(3, 8) };
    const menu = { heading: random.word(3, 12), items: [{ id: random.word(3, 8), label: random.word(3, 8), onAction: vi.fn() }] };
    const screen = await inRouter(
      <Frame entries={entries} overrides={[]} viewKey="home" person={person} menu={menu}>
        <p>{random.word(3, 8)}</p>
      </Frame>,
    );
    const banner = screen.getByRole('banner');
    await expect.element(banner.getByRole('button')).toBeVisible();
    const header = banner.element();
    // The trigger leads with the initials circle and ends with the caret
    const trigger = banner.getByRole('button').element();
    const [avatar, caret] = [trigger.firstElementChild, trigger.lastElementChild];
    if (avatar === null || caret === null) {throw new Error('the trigger has no avatar or caret');}
    const box = header.getBoundingClientRect();
    const border = Number.parseFloat(getComputedStyle(header).borderBottomWidth);
    const above = avatar.getBoundingClientRect().top - box.top;
    const below = box.bottom - border - avatar.getBoundingClientRect().bottom;
    const after = box.right - caret.getBoundingClientRect().right;
    expect(above).toBeGreaterThan(0);
    expect(Math.abs(below - above)).toBeLessThanOrEqual(1);
    expect(Math.abs(after - above)).toBeLessThanOrEqual(1);
    expect(await axe(screen.container)).toHaveNoViolations();
  });

  test("the micro-frontend's container fills main", async () => {
    const containers: HTMLElement[] = [];
    const module: MicroFrontendModule = {
      mount: (container) => {
        containers.push(container);
      },
      unmount: () => {},
    };
    const screen = await inFrame(<Slot module={module} name="Sample" basePath="/capstone/sample" path="/capstone/sample" config={{}} />);
    await expect.poll(() => containers.length).toBeGreaterThan(0);
    const [container] = containers;
    if (!container) {throw new Error('nothing was mounted');}
    const main = screen.getByRole('main').element();
    await vi.waitFor(() => expect(container.getBoundingClientRect().bottom).toBeCloseTo(main.getBoundingClientRect().bottom, 0));
    expect(container.getBoundingClientRect().top).toBeCloseTo(main.getBoundingClientRect().top, 0);
  });
});

describe('Slot', () => {
  function recordingModule() {
    const mounted: MountProps[] = [];
    const module: MicroFrontendModule = {
      mount: (_container, props) => {
        mounted.push(props);
      },
      unmount: () => {},
    };
    return { module, mounted };
  }

  test("passes the host's sign-out to mount as onUnauthorized when given", async () => {
    const { module, mounted } = recordingModule();
    const onUnauthorized = vi.fn();
    await inRouter(<Slot module={module} name="Sample" basePath="/capstone/sample" path="/capstone/sample" config={{}} onUnauthorized={onUnauthorized} />);
    await expect.poll(() => mounted.length).toBeGreaterThan(0);
    mounted[0]?.onUnauthorized?.();
    expect(onUnauthorized).toHaveBeenCalledOnce();
  });

  test('passes no onUnauthorized when the host signs no one in', async () => {
    const { module, mounted } = recordingModule();
    await inRouter(<Slot module={module} name="Sample" basePath="/capstone/sample" path="/capstone/sample" config={{}} />);
    await expect.poll(() => mounted.length).toBeGreaterThan(0);
    expect(mounted[0]).not.toHaveProperty('onUnauthorized');
  });
});
