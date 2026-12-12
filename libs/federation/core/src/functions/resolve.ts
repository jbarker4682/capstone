import { SITE_ROOT } from '../constants.ts';
import type { Registry, Resolution } from '../types.ts';

function normalize(pathname: string): string {
  return pathname.length > 1 && pathname.endsWith('/')
    ? pathname.slice(0, -1)
    : pathname;
}

/**
 * Resolves which view owns `pathname`: an entry owns its path and everything below it
 * (case-sensitive).
 */
export function resolve(registry: Registry, pathname: string): Resolution {
  const path = normalize(pathname);

  if (path === SITE_ROOT) {
    return { kind: 'home' };
  }

  const entry = registry.entries.find((candidate) => {
    return path === candidate.path || path.startsWith(`${candidate.path}/`);
  });

  return entry
    ? {
        basePath: entry.path,
        entry,
        kind: 'entry',
        path,
      }
    : {
        kind: 'notFound',
        path,
      };
}
