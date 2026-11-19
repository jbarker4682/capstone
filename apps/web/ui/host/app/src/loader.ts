import { createInstance, type ModuleFederation } from '@module-federation/runtime';
import * as TanStackRouter from '@tanstack/react-router';
// The router exports no version constant; its package.json is the installed version
import routerPackage from '@tanstack/react-router/package.json' with { type: 'json' };
import type { MicroFrontendModule, RegistryEntry } from 'federation-core';
import * as React from 'react';
import * as ReactDOM from 'react-dom';
import * as ReactDOMClient from 'react-dom/client';
import * as JsxRuntime from 'react/jsx-runtime';
import * as Telemetry from 'web-shared-telemetry';
// The version chat-app's peer range is checked against (tools-build federationOptions: ^ the installed version)
import telemetryPackage from 'web-shared-telemetry/package.json' with { type: 'json' };

export const LOAD_TIMEOUT_MS = 10_000;

type Federation = Pick<ModuleFederation, 'registerRemotes' | 'loadRemote'>;

export interface Loader {
  load(entry: RegistryEntry): Promise<MicroFrontendModule>;
  /** Forget a cached module so the next load fetches it again (e.g. "Try again"). */
  invalidate(id: string): void;
}

const share = (version: string, lib: unknown) => ({
  version,
  lib: () => lib,
  shareConfig: { singleton: true, requiredVersion: `^${version}` },
});

/** The libraries the host provides to micro-frontends that declare them as peers: one copy of each for the page. */
export const HOST_SHARED = {
  react: share(React.version, React),
  'react/jsx-runtime': share(React.version, JsxRuntime),
  'react-dom': share(ReactDOM.version, ReactDOM),
  'react-dom/client': share(ReactDOM.version, ReactDOMClient),
  '@tanstack/react-router': share(routerPackage.version, TanStackRouter),
  // One session id and one trace relay for the host's Web Vitals and the chat page's spans (spec 012 T031)
  'web-shared-telemetry': share(telemetryPackage.version, Telemetry),
};

/** The host's federation instance: provides the shared libraries micro-frontends declare as peers. */
export function createFederation(): Federation {
  return createInstance({ name: 'host', remotes: [], shared: HOST_SHARED });
}

function isModule(value: unknown): value is MicroFrontendModule {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return typeof candidate['mount'] === 'function' && typeof candidate['unmount'] === 'function';
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), timeoutMs);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

export function createLoader(federation: Federation, timeoutMs = LOAD_TIMEOUT_MS): Loader {
  // One promise per entry so concurrent and repeated mounts share a single module instance
  const modules = new Map<string, Promise<MicroFrontendModule>>();

  async function fetchModule(entry: RegistryEntry): Promise<MicroFrontendModule> {
    const name = `mfe_${entry.id.replaceAll('-', '_')}`;
    // force: a retry after a failure must replace the remote the runtime already holds
    federation.registerRemotes([{ name, entry: `${entry.location}mf-manifest.json` }], { force: true });
    const loaded = await federation.loadRemote<unknown>(`${name}/mount`);
    if (!isModule(loaded)) throw new Error(`${entry.name} does not export mount and unmount`);
    return loaded;
  }

  return {
    load(entry) {
      let module = modules.get(entry.id);
      if (!module) {
        module = withTimeout(fetchModule(entry), timeoutMs, `${entry.name} took longer than 10 seconds to load`);
        modules.set(entry.id, module);
        module.catch(() => modules.delete(entry.id));
      }
      return module;
    },
    invalidate(id) {
      modules.delete(id);
    },
  };
}
