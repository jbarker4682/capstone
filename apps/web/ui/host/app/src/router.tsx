import {
  createRootRouteWithContext,
  createRoute,
  createRouter,
  notFound,
  Outlet,
  redirect,
  useRouter,
  useRouterState,
  type ErrorComponentProps,
} from '@tanstack/react-router';
import { resolve, SITE_ROOT, type AppliedOverrides, type RegistryEntry, type Resolution } from 'federation-core';
import type { ReactElement } from 'react';
import type { Loader } from './loader.ts';
import type { Session, SignIn } from './sign-in/sign-in.ts';
import { Slot } from './slot.tsx';
import { EntryError, SiteError } from './views/errors.tsx';
import { Frame } from './views/frame.tsx';
import { Home } from './views/home.tsx';
import { NotFound } from './views/not-found.tsx';
import { SignInPrompt } from './views/sign-in-prompt.tsx';
import { SignInUnavailable } from './views/sign-in-unavailable.tsx';
import { EntryPending, SitePending } from './views/status.tsx';
import { useDocumentTitle } from './views/title.ts';

export interface HostContext {
  /** Started once at page load; every navigation reads the same result. */
  registry: Promise<AppliedOverrides>;
  loader: Loader;
  /** The sign-in option the registry names, and the session it reported; both started once at page load (plan D6). */
  signIn: Promise<SignIn>;
  session: Promise<Session>;
}

// The workspace is shown only with no sign-in or to a signed-in person (contract section 2)
function showsWorkspace(session: Session): boolean {
  return session.state === 'open' || session.state === 'signed-in';
}

// One shared object: Slot remounts when its config changes identity
const EMPTY_CONFIG: Readonly<Record<string, string>> = Object.freeze({});

const rootRoute = createRootRouteWithContext<HostContext>()({
  loader: async ({ context }) => {
    const [{ registry, applied }, signIn, session] = await Promise.all([context.registry, context.signIn, context.session]);
    const overrides = registry.entries.filter((entry) => applied.includes(entry.id)).map(({ id, location }) => ({ id, location }));
    return { registry, overrides, signIn, session };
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

// The declared return type keeps rootRoute's loader data from depending on its own component's inferred type
function RootView(): ReactElement | null {
  const { registry, overrides, signIn, session } = rootRoute.useLoaderData();
  const pathname = usePathname();
  // The option has left for the sign-in page: no host UI before sign-in (Phase 4 plan D8)
  if (session.state === 'leaving') return null;
  if (session.state === 'signed-out') {
    return <SignInPrompt {...(session.problem !== undefined && { problem: session.problem })} onSignIn={() => void signIn.signIn()} />;
  }
  if (session.state === 'unavailable') return <SignInUnavailable onRetry={() => window.location.reload()} />;
  // The option gives the name menu, so the frame shows whatever choices it has (AGENTS.md 0.0)
  const account = session.state === 'signed-in' ? { person: session.person, menu: signIn.accountMenu(session.person) } : {};
  return (
    <Frame entries={registry.entries} overrides={overrides} viewKey={viewKey(resolve(registry, pathname))} {...account}>
      <Outlet />
    </Frame>
  );
}

// Parent of home (index) and entries (splat): an index ranks above a splat, so /capstone is always home
const siteRoute = createRoute({ getParentRoute: () => rootRoute, path: SITE_ROOT });

// The workspace is its tabs, so /capstone (where sign-in returns) opens the first one; the list of entries is left
// only for a registry with none. A registry that failed to load is the root loader's site error, so it is not
// rethrown here. redirect's throw option throws the router's redirect itself (router-core redirect.d.ts)
const homeRoute = createRoute({
  getParentRoute: () => siteRoute,
  path: '/',
  beforeLoad: async ({ context }) => {
    const first = await context.registry.then(
      ({ registry }) => registry.entries[0],
      () => undefined,
    );
    if (first) redirect({ to: first.path, replace: true, throw: true });
  },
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
    const [{ registry }, signIn, session] = await Promise.all([context.registry, context.signIn, context.session]);
    const resolution = resolve(registry, location.pathname);
    if (resolution.kind !== 'entry') throw notFound();
    // No remote code for a visitor the Sign-in prompt is shown to; the root view renders no outlet then
    if (!showsWorkspace(session)) return { ...resolution, module: undefined, onUnauthorized: undefined };
    const onUnauthorized = session.state === 'signed-in' ? () => void signIn.signOut() : undefined;
    return { ...resolution, module: await context.loader.load(resolution.entry), onUnauthorized };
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
  component: function EntryView(): ReactElement | null {
    const { entry, basePath, path, module, onUnauthorized } = entryRoute.useLoaderData();
    useDocumentTitle(entry.name);
    if (module === undefined) return null;
    // The micro-frontend renders its page's one h1 (micro-frontend contract)
    return (
      <Slot
        key={entry.id}
        module={module}
        name={entry.name}
        basePath={basePath}
        path={path}
        config={entry.config ?? EMPTY_CONFIG}
        {...(onUnauthorized !== undefined && { onUnauthorized })}
      />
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

// A route's hooks (useLoaderData, useRouteContext, useRouter) read their types through the registered router
// (react-router useLoaderData.d.ts, TRouter = RegisteredRouter); unregistered, that is AnyRouter and every read is any
declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof createHostRouter>;
  }
}
