import { createRoute } from '@tanstack/react-router';

import { siteRoute } from '../site/route.ts';
import { loadRemote } from './loader.ts';
import { ErrorView } from './views/ErrorView.tsx';
import { PendingView } from './views/PendingView.tsx';
import { RemoteView } from './views/RemoteView.tsx';

// One splat route for every remote: TanStack remounts on a route change but not on a params change,
// so moving within a remote's paths keeps the micro-frontend mounted (FR-007), whatever its depth
export const remoteRoute = createRoute({
  path: '$',
  // Show the loading state for every real load (FR-009); a cached module resolves before it can appear
  pendingMs: 0,
  component: RemoteView,
  errorComponent: ErrorView,
  getParentRoute: () => siteRoute,
  loader: loadRemote,
  pendingComponent: PendingView,
});
