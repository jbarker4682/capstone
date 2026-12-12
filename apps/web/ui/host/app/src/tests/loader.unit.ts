import type { RemoteRegistration } from 'federation-core';
import * as Telemetry from 'web-shared-telemetry';
import telemetryPackage from 'web-shared-telemetry/package.json' with { type: 'json' };

import { HOST_SHARED } from '../constants.ts';
import { createLoader } from '../functions/create-loader.ts';

const entry: RemoteRegistration = { id: 'sample-app', name: 'Sample', path: '/capstone/sample', location: '/sample/1.0.0/' };
const module = { mount: () => {}, unmount: () => {} };

type Federation = Parameters<typeof createLoader>[0];

// A plain object keeps loadRemote's generic signature (a vi.fn mock type drops it); spies only record calls
function fakeFederation(...results: Array<Promise<unknown>>) {
  const federation: Federation = {
    registerRemotes() {},
    loadRemote<T>(_id: string) {
      return (results.shift() ?? Promise.resolve(module)) as Promise<T | null>;
    },
  };
  return {
    federation,
    registerRemotes: vi.spyOn(federation, 'registerRemotes'),
    loadRemote: vi.spyOn(federation, 'loadRemote'),
  };
}

describe('HOST_SHARED', () => {
  it('shares the telemetry module the host itself imports, once for the page, at its package version', () => {
    const shared = HOST_SHARED['web-shared-telemetry'];
    expect(shared.lib()).toBe(Telemetry);
    expect(shared.version).toBe(telemetryPackage.version);
    expect(shared.shareConfig.singleton).toBe(true);
  });
});

describe('createLoader', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('registers the entry manifest and loads its mount module once', async () => {
    const { federation, registerRemotes, loadRemote } = fakeFederation();
    const loader = createLoader(federation);

    await expect(loader.load(entry)).resolves.toBe(module);
    await loader.load(entry);

    expect(registerRemotes).toHaveBeenCalledWith([{ name: 'mfe_sample_app', entry: '/sample/1.0.0/mf-manifest.json' }], {
      force: true,
    });
    expect(loadRemote).toHaveBeenCalledTimes(1);
    expect(loadRemote).toHaveBeenCalledWith('mfe_sample_app/mount');
  });

  it('rejects a module without mount and unmount', async () => {
    const loader = createLoader(fakeFederation(Promise.resolve({ mount: () => {} })).federation);

    await expect(loader.load(entry)).rejects.toThrow('Sample does not export mount and unmount');
  });

  it('tries again after a failed load', async () => {
    const { federation, loadRemote } = fakeFederation(Promise.reject(new Error('offline')));
    const loader = createLoader(federation);

    await expect(loader.load(entry)).rejects.toThrow('offline');
    await expect(loader.load(entry)).resolves.toBe(module);
    expect(loadRemote).toHaveBeenCalledTimes(2);
  });

  it('rejects when loading takes longer than the timeout', async () => {
    vi.useFakeTimers();
    const loader = createLoader(fakeFederation(new Promise(() => {})).federation);

    const loading = expect(loader.load(entry)).rejects.toThrow('Sample took longer than 10 seconds to load');
    await vi.advanceTimersByTimeAsync(10_000);
    await loading;
  });

  it('loads again after invalidate', async () => {
    const { federation, loadRemote } = fakeFederation();
    const loader = createLoader(federation);

    await loader.load(entry);
    loader.invalidate(entry.id);
    await loader.load(entry);

    expect(loadRemote).toHaveBeenCalledTimes(2);
  });
});
