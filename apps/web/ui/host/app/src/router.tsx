import {
  createRootRouteWithContext,
  createRoute,
  createRouter,
  notFound,
  Outlet,
  useRouter,
  useRouterState,
  type ErrorComponentProps,
} from '@tanstack/react-router';
import { resolve, SITE_ROOT, type AppliedOverrides, type RegistryEntry, type Resolution } from 'federation-core';
import type { Loader } from './loader.ts';
import { Slot } from './slot.tsx';
import { EntryError, SiteError } from './views/errors.tsx';
import { Frame } from './views/frame.tsx';
import { Home } from './views/home.tsx';
import { NotFound } from './views/not-found.tsx';
import { EntryPending, SitePending } from './views/status.tsx';
import { useDocumentTitle } from './views/title.ts';

export interface HostContext {
  /** Started once at page load; every navigation reads the same result. */
  registry: Promise<AppliedOverrides>;
  loader: Loader;
}

// One shared object: Slot remounts when its config changes identity
const EMPTY_CONFIG: Readonly<Record<string, string>> = Object.freeze({});

const rootRoute = createRootRouteWithContext<HostContext>()({
  loader: async ({ context }) => {
    const { registry, applied } = await context.registry;
    const overrides = registry.entries.filter((entry) => applied.includes(entry.id)).map(({ id, location }) => ({ id, location }));
    return { registry, overrides };
  },
  pendingComponent: SitePending,
  errorComponent: ({ error }: ErrorComponentProps) => <SiteError error={error} />,
  component: RootView,
});

function viewKey(resolution: Resolution): string {
  return resolution.kind === 'entry' ? `entry:${resolution.entry.id}` : resolution.kind;
}

function usePathname(): string {
  return useRouterState({ select: (state) => state.location.pathname });
}

function RootView() {
  const { registry, overrides } = rootRoute.useLoaderData();
  const pathname = usePathname();
  return (
    <Frame entries={registry.entries} overrides={overrides} viewKey={viewKey(resolve(registry, pathname))}>
      <Outlet />
    </Frame>
  );
}

// Parent of home (index) and entries (splat): an index ranks above a splat, so /capstone is always home
const siteRoute = createRoute({ getParentRoute: () => rootRoute, path: SITE_ROOT });

const homeRoute = createRoute({
  getParentRoute: () => siteRoute,
  path: '/',
  component: function HomeView() {
    return <Home entries={rootRoute.useLoaderData().registry.entries} />;
  },
});

/** The entry owning the path being shown (or loaded); pending and error views have no loader data. */
function useEntryAtPath(): RegistryEntry | undefined {
  const resolution = resolve(rootRoute.useLoaderData().registry, usePathname());
  return resolution.kind === 'entry' ? resolution.entry : undefined;
}

// One splat route for every entry: TanStack remounts on a route change but not on a params change,
// so moving within an entry's paths keeps the micro-frontend mounted (FR-007), whatever its depth
const entryRoute = createRoute({
  getParentRoute: () => siteRoute,
  path: '$',
  // Show the loading state for every real load (FR-009); a cached module resolves before it can appear
  pendingMs: 0,
  loader: async ({ context, location }) => {
    const resolution = resolve((await context.registry).registry, location.pathname);
    if (resolution.kind !== 'entry') throw notFound();
    return { ...resolution, module: await context.loader.load(resolution.entry) };
  },
  pendingComponent: function EntryPendingView() {
    return <EntryPending name={useEntryAtPath()?.name ?? 'page'} />;
  },
  errorComponent: function EntryErrorView({ error, reset }: ErrorComponentProps) {
    const entry = useEntryAtPath();
    const router = useRouter();
    const { loader } = rootRoute.useRouteContext();
    const retry = () => {
      if (entry) loader.invalidate(entry.id);
      reset();
      void router.invalidate();
    };
    return <EntryError name={entry?.name ?? 'This page'} error={error} onRetry={retry} />;
  },
  component: function EntryView() {
    const { entry, basePath, path, module } = entryRoute.useLoaderData();
    useDocumentTitle(entry.name);
    return (
      <>
        <h1>{entry.name}</h1>
        <Slot key={entry.id} module={module} name={entry.name} basePath={basePath} path={path} config={entry.config ?? EMPTY_CONFIG} />
      </>
    );
  },
});

export function createHostRouter(context: HostContext) {
  return createRouter({
    routeTree: rootRoute.addChildren([siteRoute.addChildren([homeRoute, entryRoute])]),
    context,
    defaultPreload: 'intent',
    defaultNotFoundComponent: NotFound,
  });
}
