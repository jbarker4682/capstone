import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomSource } from 'tools-test-isolated/generate';
import { IMMUTABLE, REVALIDATE } from '../cdn-store.ts';
import { parseOverridePairs, releaseS3, type ReleaseInput, type ReleaseS3Deps, type ReleaseS3Options } from '../release-s3.ts';
import { memoryCdn, type MemoryCdn } from './memory-cdn.unit.ts';

// release-s3 owns the live entry points: snapshot, check, copy, upload, invalidate, wait; restore puts them back
// (contract AWS 6.2, critique R2-C17, R3-C22, R4-C16; T022)
const SOURCE = {
  version: 1,
  entries: [
    { id: 'chat', name: 'Chat', path: '/capstone/chat', location: '/chat-app/0.0.1/' },
    { id: 'docs', name: 'Docs', path: '/capstone/docs', location: 'https://example.com/docs/' },
  ],
};
// The stack's sign-in setting: any { kind, settings }, since release-s3 copies it without reading it (spec 014 T014)
const random = randomSource(14);
const AUTH = { kind: random.word(3, 10), settings: { [random.key()]: random.word(), [random.key()]: random.int(0, 99) } };
const RELEASED = {
  ...SOURCE,
  auth: AUTH,
  entries: [
    { id: 'chat', name: 'Chat', path: '/capstone/chat', location: '/chat-app/0.0.1-git-abc1234/' },
    { id: 'docs', name: 'Docs', path: '/capstone/docs', location: 'https://example.com/docs/' },
  ],
};
const ASSET = { cacheControl: IMMUTABLE, contentType: 'text/html; charset=utf-8' };

let snapshotDir: string;
let options: ReleaseS3Options;

beforeEach(() => {
  snapshotDir = join(mkdtempSync(join(tmpdir(), 'release-s3-')), 'previous');
  options = { snapshotDir, pollEveryMs: 2000, pollForMs: 60_000 };
});

afterEach(() => {
  rmSync(join(snapshotDir, '..'), { recursive: true, force: true });
});

function deps(cdn: MemoryCdn, slept: number[] = []): ReleaseS3Deps {
  return {
    store: cdn.store,
    edge: cdn.edge,
    sleep: (ms) => {
      slept.push(ms);
      return Promise.resolve();
    },
  };
}

// A bucket where version git-abc1234 of the chat app and the host page are published
async function published(cdn: MemoryCdn): Promise<void> {
  await cdn.store.put('chat-app/0.0.1-git-abc1234/mf-manifest.json', '{}', ASSET);
  await cdn.store.put('host-app/0.0.1-git-abc1234/index.html', '<html>new</html>', ASSET);
  cdn.writes.length = 0;
}

const registryRelease: Extract<ReleaseInput, { kind: 'registry' }> = {
  kind: 'registry',
  registry: SOURCE,
  versionSuffix: 'git-abc1234',
  hostVersion: '0.0.1',
  hostAuth: JSON.stringify(AUTH),
};

describe('releaseS3 --registry', () => {
  it('copies the host page and uploads the suffixed registry, both revalidated, then invalidates both paths', async () => {
    const cdn = memoryCdn();
    await published(cdn);
    await expect(releaseS3(deps(cdn), registryRelease, options)).resolves.toBe(
      'released registry.json and host-app/0.0.1-git-abc1234/index.html as capstone/index.html',
    );
    expect(cdn.writes).toEqual(['copy host-app/0.0.1-git-abc1234/index.html capstone/index.html', 'put registry.json']);
    expect(cdn.objects.get('capstone/index.html')).toEqual({
      body: '<html>new</html>',
      headers: { cacheControl: REVALIDATE, contentType: 'text/html; charset=utf-8' },
    });
    const registry = cdn.objects.get('registry.json');
    expect(JSON.parse(registry?.body ?? '')).toEqual(RELEASED);
    expect(registry?.headers).toEqual({ cacheControl: REVALIDATE, contentType: 'application/json; charset=utf-8' });
    expect(cdn.invalidations).toEqual([['/registry.json', '/capstone/index.html']]);
  });

  it('snapshots the live entry points first, listing the absent ones', async () => {
    const cdn = memoryCdn();
    await published(cdn);
    await cdn.store.put('capstone/index.html', '<html>old</html>', ASSET);
    await releaseS3(deps(cdn), registryRelease, options);
    expect(readFileSync(join(snapshotDir, 'index.html'), 'utf8')).toBe('<html>old</html>');
    expect(existsSync(join(snapshotDir, 'registry.json'))).toBe(false);
    expect(JSON.parse(readFileSync(join(snapshotDir, 'absent.json'), 'utf8'))).toEqual(['registry.json']);
  });

  it.each([
    [undefined, 'release-s3: --registry needs the stack output HostAuth (dist/tools/infra/cdk-outputs.json)'],
    ['{kind', 'release-s3: the stack output HostAuth is not JSON'],
    [JSON.stringify({ kind: random.int(0, 9) }), 'registry: auth must be { kind, settings }, kind matching [a-z0-9-]+'],
  ])('refuses HostAuth %j before the snapshot and any write', async (hostAuth, message) => {
    const cdn = memoryCdn();
    await published(cdn);
    await expect(releaseS3(deps(cdn), { ...registryRelease, hostAuth }, options)).rejects.toThrow(message);
    expect(cdn.writes).toEqual([]);
    expect(existsSync(snapshotDir)).toBe(false);
  });

  it('refuses before any write when a manifest or the host page is missing', async () => {
    const cdn = memoryCdn();
    await expect(releaseS3(deps(cdn), registryRelease, options)).rejects.toThrow(
      'release-s3: not in the bucket, nothing released: chat-app/0.0.1-git-abc1234/mf-manifest.json, host-app/0.0.1-git-abc1234/index.html',
    );
    expect(cdn.writes).toEqual([]);
  });

  it('polls the edge every 2 s until it serves the released registry', async () => {
    let calls = 0;
    const cdn = memoryCdn((objects) => {
      calls += 1;
      return calls < 3 ? { status: 200, body: '{"stale":true}' } : { status: 200, body: objects.get('registry.json')?.body ?? '' };
    });
    await published(cdn);
    const slept: number[] = [];
    await releaseS3(deps(cdn, slept), registryRelease, options);
    expect(slept).toEqual([2000, 2000]);
  });

  it('fails after 60 s when the edge never serves it', async () => {
    const cdn = memoryCdn(() => ({ status: 200, body: '{"stale":true}' }));
    await published(cdn);
    const slept: number[] = [];
    await expect(releaseS3(deps(cdn, slept), registryRelease, options)).rejects.toThrow(
      'release-s3: the edge did not serve the released /registry.json within 60 s',
    );
    expect(slept).toHaveLength(29);
  });
});

// Pairs, not JSON: Nx drops the double quotes from a JSON argument forwarded after -- (T030 rollback run)
describe('parseOverridePairs', () => {
  it('maps each <app>=<version> pair, keeping everything after the first =', () => {
    expect(parseOverridePairs(['chat-app=0.0.1-git-0b7a98c', 'host-app=1.0.0=x'])).toEqual({
      'chat-app': '0.0.1-git-0b7a98c',
      'host-app': '1.0.0=x',
    });
  });

  it.each(['chat-app', '=0.0.1', 'chat-app='])('refuses %j', (pair) => {
    expect(() => parseOverridePairs([pair])).toThrow(`release-s3: --registry-override takes <app>=<version>, got '${pair}'`);
  });

  it('refuses an app named twice', () => {
    expect(() => parseOverridePairs(['chat-app=1', 'chat-app=2'])).toThrow("release-s3: --registry-override names 'chat-app' twice");
  });
});

describe('releaseS3 --registry-override', () => {
  async function live(cdn: MemoryCdn): Promise<void> {
    await published(cdn);
    await cdn.store.put('chat-app/0.0.1-git-old0000/mf-manifest.json', '{}', ASSET);
    await cdn.store.put('registry.json', JSON.stringify(RELEASED), ASSET);
    await cdn.store.put('capstone/index.html', '<html>new</html>', ASSET);
    cdn.writes.length = 0;
  }

  it('points the named app at the given version and leaves the host page when host-app is not named (R3-C22)', async () => {
    const cdn = memoryCdn();
    await live(cdn);
    await expect(releaseS3(deps(cdn), { kind: 'overrides', overrides: { 'chat-app': '0.0.1-git-old0000' } }, options)).resolves.toBe(
      'released registry.json',
    );
    expect(cdn.writes).toEqual(['put registry.json']);
    const released = JSON.parse(cdn.objects.get('registry.json')?.body ?? '');
    expect(released.entries[0].location).toBe('/chat-app/0.0.1-git-old0000/');
    expect(released.auth).toEqual(AUTH);
    expect(cdn.objects.get('capstone/index.html')?.body).toBe('<html>new</html>');
  });

  it('copies the named host page version when host-app is named', async () => {
    const cdn = memoryCdn();
    await live(cdn);
    await cdn.store.put('host-app/0.0.1-git-old0000/index.html', '<html>old</html>', ASSET);
    await releaseS3(deps(cdn), { kind: 'overrides', overrides: { 'host-app': '0.0.1-git-old0000' } }, options);
    expect(cdn.objects.get('capstone/index.html')?.body).toBe('<html>old</html>');
  });

  it.each([
    [{ 'search-app': '1.0.0' }, "release-s3: unknown app id 'search-app' in --registry-override"],
    [{ 'chat-app': '../x' }, 'release-s3: --registry-override takes app ids (a-z, 0-9, -) and versions (0-9, A-Z, a-z, . + -)'],
    [['chat-app'], 'release-s3: --registry-override takes app ids (a-z, 0-9, -) and versions (0-9, A-Z, a-z, . + -)'],
  ])('refuses %j', async (overrides, message) => {
    const cdn = memoryCdn();
    await live(cdn);
    await expect(releaseS3(deps(cdn), { kind: 'overrides', overrides }, options)).rejects.toThrow(message);
    expect(cdn.writes).toEqual([]);
  });
});

describe('releaseS3 --restore', () => {
  it('puts back what the snapshot saved, deletes what it recorded as absent, and waits for the edge', async () => {
    const cdn = memoryCdn();
    await published(cdn);
    await cdn.store.put('capstone/index.html', '<html>old</html>', ASSET);
    await releaseS3(deps(cdn), registryRelease, options);
    cdn.writes.length = 0;
    cdn.invalidations.length = 0;

    await expect(releaseS3(deps(cdn), { kind: 'restore', dir: snapshotDir }, options)).resolves.toBe(
      `restored the live entry points from ${snapshotDir}`,
    );
    expect(cdn.writes).toEqual(['delete registry.json', 'put capstone/index.html']);
    expect(cdn.objects.get('capstone/index.html')).toEqual({
      body: '<html>old</html>',
      headers: { cacheControl: REVALIDATE, contentType: 'text/html; charset=utf-8' },
    });
    expect(cdn.invalidations).toEqual([['/registry.json', '/capstone/index.html']]);
  });

  it('refuses a folder that is not a snapshot', async () => {
    await expect(releaseS3(deps(memoryCdn()), { kind: 'restore', dir: snapshotDir }, options)).rejects.toThrow(
      `release-s3: ${snapshotDir} is not a release snapshot (no absent.json)`,
    );
  });
});
