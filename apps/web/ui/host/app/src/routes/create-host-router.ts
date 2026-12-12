import { createRouter } from '@tanstack/react-router';

import type { HostContext } from '../types.ts';
import { homeRoute } from './home/route.ts';
import { remoteRoute } from './remote/route.ts';
import { rootRoute } from './root/route.ts';
import { NotFoundView } from './shared/views/NotFoundView.tsx';
import { siteRoute } from './site/route.ts';

/**
 * Builds the host application's TanStack Router instance wired with the root, site, home, and
 * remote micro-frontend routes.
 */
export function createHostRouter(context: HostContext) {
  return createRouter({
    context,
    defaultNotFoundComponent: NotFoundView,
    defaultPreload: 'intent',
    routeTree: rootRoute.addChildren([
      siteRoute.addChildren([homeRoute, remoteRoute]),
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
