import { SITE_ROOT } from '../constants.ts';
import type { Registry, Resolution } from '../types.ts';

function normalize(pathname: string): string {
  return pathname.length > 1 && pathname.endsWith('/')
    ? pathname.slice(0, -1)
    : pathname;
}

/**
 * Resolves which host route owns `pathname`: a remote owns its configured path prefix and
 * everything below it (case-sensitive).
 */
export function resolve(registry: Registry, pathname: string): Resolution {
  const path = normalize(pathname);

  if (path === SITE_ROOT) {
    return { routeType: 'home' };
  }

  const remote = registry.entries.find((candidate) => {
    return path === candidate.path || path.startsWith(`${candidate.path}/`);
  });

  return remote
    ? {
        basePath: remote.path,
        path,
        remote,
        routeType: 'remote',
      }
    : {
        path,
        routeType: 'notFound',
      };
}
