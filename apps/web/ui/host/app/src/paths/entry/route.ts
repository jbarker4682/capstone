import { createRoute } from '@tanstack/react-router';

import { siteRoute } from '../site/route.ts';
import { loadEntry } from './loader.ts';
import { EntryView } from './views/EntryView.tsx';
import { ErrorView } from './views/ErrorView.tsx';
import { PendingView } from './views/PendingView.tsx';

// One splat route for every entry: TanStack remounts on a route change but not on a params change,
// so moving within an entry's paths keeps the micro-frontend mounted (FR-007), whatever its depth
export const entryRoute = createRoute({
  path: '$',
  // Show the loading state for every real load (FR-009); a cached module resolves before it can appear
  pendingMs: 0,
  component: EntryView,
  errorComponent: ErrorView,
  getParentRoute: () => siteRoute,
  loader: loadEntry,
  pendingComponent: PendingView,
});
