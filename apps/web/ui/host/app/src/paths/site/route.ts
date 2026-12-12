import { createRoute } from '@tanstack/react-router';
import { SITE_ROOT } from 'federation-core';

import { rootRoute } from '../root/route.ts';

// Parent of home (index) and entries (splat): an index ranks above a splat, so /capstone is always home
export const siteRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: SITE_ROOT,
});
