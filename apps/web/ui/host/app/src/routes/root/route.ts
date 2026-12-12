import { createRootRouteWithContext } from '@tanstack/react-router';

import type { HostContext } from '../../types.ts';
import { SitePending } from '../../views/status.tsx';
import { ErrorView } from './views/ErrorView.tsx';
import { RootView } from './views/RootView.tsx';

export const rootRoute = createRootRouteWithContext<HostContext>()({
  component: RootView,
  errorComponent: ErrorView,
  loader: async ({ context }) => {
    const [{ applied, registry }, signIn, session] = await Promise.all([
      context.registry,
      context.signIn,
      context.session,
    ]);

    const overrides = registry.entries
      .filter((remote) => applied.includes(remote.id))
      .map(({ id, location }) => ({
        id,
        location,
      }));

    return {
      overrides,
      registry,
      session,
      signIn,
    };
  },
  pendingComponent: SitePending,
});
