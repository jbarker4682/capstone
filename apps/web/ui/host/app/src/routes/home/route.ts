import { createRoute, redirect } from '@tanstack/react-router';
import type { RemoteRegistration } from 'federation-core';

import { siteRoute } from '../site/route.ts';
import { HomeView } from './views/HomeView.tsx';

// The workspace is its tabs, so /capstone (where sign-in returns) opens the first one; the list of remotes is left
// only for a registry with none. A registry that failed to load is the root loader's site error, so it is not
// rethrown here. redirect's throw option throws the router's redirect itself (router-core redirect.d.ts)
export const homeRoute = createRoute({
  path: '/',
  beforeLoad: async ({ context }) => {
    let first: RemoteRegistration | undefined;

    try {
      const { registry } = await context.registry;
      first = registry.entries[0];
    } catch {
      first = undefined;
    }

    if (first) {
      redirect({
        replace: true,
        throw: true,
        to: first.path,
      });
    }
  },
  component: HomeView,
  getParentRoute: () => siteRoute,
});
