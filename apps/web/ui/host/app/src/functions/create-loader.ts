import type { MicroFrontendModule, RemoteRegistration } from 'federation-core';

import { LOAD_TIMEOUT_MS } from '../constants.ts';
import type { Federation, Loader } from '../types.ts';

function isModule(value: unknown): value is MicroFrontendModule {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const candidate = value as Record<string, unknown>;

  return typeof candidate['mount'] === 'function' && typeof candidate['unmount'] === 'function';
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;

  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), timeoutMs);
  });

  return Promise.race([promise, timeout]).finally(() => {
    clearTimeout(timer);
  });
}

/**
 * Creates a runtime loader that registers remotes on demand, validates the `mount`/`unmount`
 * contract, enforces a load timeout, and caches one promise per entry id.
 */
export function createLoader(federation: Federation, timeoutMs = LOAD_TIMEOUT_MS): Loader {
  // One promise per entry so concurrent and repeated mounts share a single module instance
  const modules = new Map<string, Promise<MicroFrontendModule>>();

  async function fetchModule(entry: RemoteRegistration): Promise<MicroFrontendModule> {
    const name = `mfe_${entry.id.replaceAll('-', '_')}`;

    // force: a retry after a failure must replace the remote the runtime already holds
    federation.registerRemotes(
      [
        {
          entry: `${entry.location}mf-manifest.json`,
          name,
        },
      ],
      { force: true },
    );

    const loaded = await federation.loadRemote<unknown>(`${name}/mount`);

    if (!isModule(loaded)) {
      throw new Error(`${entry.name} does not export mount and unmount`);
    }

    return loaded;
  }

  return {
    invalidate(id) {
      modules.delete(id);
    },

    load(entry) {
      let module = modules.get(entry.id);

      if (!module) {
        module = withTimeout(
          fetchModule(entry),
          timeoutMs,
          `${entry.name} took longer than 10 seconds to load`,
        );

        modules.set(entry.id, module);

        module.catch(() => {
          modules.delete(entry.id);
        });
      }

      return module;
    },
  };
}
