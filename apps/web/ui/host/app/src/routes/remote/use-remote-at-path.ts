import { getRouteApi } from '@tanstack/react-router';
import { resolve, type RemoteRegistration } from 'federation-core';

import { usePathname } from '../../hooks/use-pathname.ts';

const rootRouteApi = getRouteApi('__root__');

/**
 * Returns the remote registration owning the current pathname (used by pending and error views,
 * which have no remote loader data).
 */
export function useRemoteAtPath(): RemoteRegistration | undefined {
  const { registry } = rootRouteApi.useLoaderData();
  const resolution = resolve(registry, usePathname());

  return resolution.routeType === 'remote'
    ? resolution.remote
    : undefined;
}
