import type { Registry, RegistryEntry } from './registry.ts';

export const SITE_ROOT = '/capstone';

export type Resolution =
  | { kind: 'home' }
  | { kind: 'entry'; entry: RegistryEntry; basePath: string; path: string }
  | { kind: 'notFound'; path: string };

function normalize(pathname: string): string {
  return pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
}

/** Which view owns a path: an entry owns its path and everything below it (case-sensitive). */
export function resolve(registry: Registry, pathname: string): Resolution {
  const path = normalize(pathname);
  if (path === SITE_ROOT) return { kind: 'home' };
  const entry = registry.entries.find((candidate) => path === candidate.path || path.startsWith(`${candidate.path}/`));
  return entry ? { kind: 'entry', entry, basePath: entry.path, path } : { kind: 'notFound', path };
}
