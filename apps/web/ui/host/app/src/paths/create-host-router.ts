import { createRouter } from '@tanstack/react-router';

import type { HostContext } from '../types.ts';
import { NotFoundView } from './shared/views/NotFoundView.tsx';
import { entryRoute } from './entry/route.ts';
import { homeRoute } from './home/route.ts';
import { rootRoute } from './root/route.ts';
import { siteRoute } from './site/route.ts';

/**
 * Builds the host application's TanStack Router instance wired with the root, site, home, and
 * micro-frontend entry routes.
 */
export function createHostRouter(context: HostContext) {
  return createRouter({
    context,
    defaultNotFoundComponent: NotFoundView,
    defaultPreload: 'intent',
    routeTree: rootRoute.addChildren([
      siteRoute.addChildren([homeRoute, entryRoute]),
    ]),
  });
}

// A route's hooks (useLoaderData, useRouteContext, useRouter) read their types through the registered router
// (react-router useLoaderData.d.ts, TRouter = RegisteredRouter); unregistered, that is AnyRouter and every read is any
declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof createHostRouter>;
  }
}
