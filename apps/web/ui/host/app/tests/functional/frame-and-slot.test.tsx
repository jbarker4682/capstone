import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import type { MicroFrontendModule, MountProps } from 'federation-core';
import type { ReactNode } from 'react';
import { axe } from 'tools-test-isolated';
import { randomSource } from 'tools-test-isolated/generate';
import { render } from 'tools-test-isolated/react';
import { Slot } from '../../src/slot.tsx';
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

  test('shows who is signed in and a Sign out button that calls the host', async () => {
    const onSignOut = vi.fn();
    const screen = await inRouter(
      <Frame entries={[]} overrides={[]} viewKey="home" person={person} onSignOut={onSignOut}>
        <p>workspace</p>
      </Frame>,
    );
    await expect
      .element(screen.getByText(`${person.firstName} ${person.lastName} (${person.login}) · ${person.title}`, { exact: true }))
      .toBeVisible();
    await screen.getByRole('button', { name: 'Sign out' }).click();
    expect(onSignOut).toHaveBeenCalledOnce();
    expect(await axe(screen.container)).toHaveNoViolations();
  });

  test('lists the entries, marks the shown one current, and routes a click on the client', async () => {
    const entries = Array.from({ length: random.int(2, 4) }, (_, index) => {
      const slug = `${random.word(3, 8)}${index}`;
      return { id: slug, name: `${random.word(3, 8)} ${index}`, path: `/capstone/${slug}`, location: `https://cdn.test/${slug}/` };
    });
    const [shown, next] = entries;
    if (!shown || !next) throw new Error('fewer than two entries');
    const rootRoute = createRootRoute({
      component: () => (
        <Frame entries={entries} overrides={[]} viewKey={`entry:${shown.id}`}>
          <p>workspace</p>
        </Frame>
      ),
    });
    const router = createRouter({ routeTree: rootRoute, history: createMemoryHistory({ initialEntries: [shown.path] }) });
    await router.load();
    const screen = await render(<RouterProvider router={router} />);
    const nav = screen.getByRole('navigation', { name: 'Micro-frontends' });
    for (const entry of entries) await expect.element(nav.getByRole('link', { name: entry.name })).toHaveAttribute('href', entry.path);
    await expect.element(nav.getByRole('link', { name: shown.name })).toHaveAttribute('aria-current', 'page');
    await expect.element(nav.getByRole('link', { name: next.name })).not.toHaveAttribute('aria-current');
    await nav.getByRole('link', { name: next.name }).click();
    await expect.poll(() => router.state.location.pathname).toBe(next.path);
    expect(await axe(screen.container)).toHaveNoViolations();
  });

  test('without sign-in, shows neither', async () => {
    const screen = await inRouter(
      <Frame entries={[]} overrides={[]} viewKey="home">
        <p>workspace</p>
      </Frame>,
    );
    await expect.element(screen.getByText('workspace')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Sign out' }).query()).toBeNull();
    expect(screen.getByText(person.login, { exact: false }).query()).toBeNull();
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
