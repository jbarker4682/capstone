import { getRouteApi } from '@tanstack/react-router';

import { Home } from '../../../views/home.tsx';

const rootRouteApi = getRouteApi('__root__');

/**
 * Fallback view shown at `/capstone/` only when the registry contains no entries to redirect to.
 */
export function HomeView() {
  const { registry } = rootRouteApi.useLoaderData();

  return <Home entries={registry.entries} />;
}
