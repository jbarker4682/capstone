import { getRouteApi } from '@tanstack/react-router';
import { resolve, type RegistryEntry } from 'federation-core';

import { usePathname } from '../../functions/use-pathname.ts';

const rootRouteApi = getRouteApi('__root__');

/**
 * Returns the registry entry owning the current pathname (used by pending and error views, which
 * have no entry loader data).
 */
export function useEntryAtPath(): RegistryEntry | undefined {
  const { registry } = rootRouteApi.useLoaderData();
  const resolution = resolve(registry, usePathname());

  return resolution.kind === 'entry'
    ? resolution.entry
    : undefined;
}
