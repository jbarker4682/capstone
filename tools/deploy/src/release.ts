import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseRegistry } from 'federation-core';

export interface ReleaseOptions {
  registryFile: string;
  cdn: string;
}

/** Validates the registry and makes it live as `<cdn>/registry.json`; returns that path. */
export function release(options: ReleaseOptions): string {
  let document: unknown;
  try {
    document = JSON.parse(readFileSync(options.registryFile, 'utf8'));
  } catch {
    // Not JSON gets the registry's own shape message
    document = undefined;
  }
  const registry = parseRegistry(document);
  for (const entry of registry.entries) {
    // Only same-origin locations live in this CDN; absolute URLs point elsewhere
    if (entry.location.startsWith('/') && !existsSync(join(options.cdn, entry.location))) {
      throw new Error(`release: entry '${entry.id}' points at ${entry.location}, which has not been published`);
    }
  }
  const target = join(options.cdn, 'registry.json');
  mkdirSync(options.cdn, { recursive: true });
  copyFileSync(options.registryFile, target);
  return target;
}
