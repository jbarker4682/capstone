import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { IMMUTABLE } from '../cdn-store.ts';
import { publishS3, type PublishProject } from '../publish-s3.ts';
import { memoryCdn } from './memory-cdn.unit.ts';

// publish-s3 writes only immutable version prefixes, never a live entry point (contract AWS 6.1, R2-C17, T022)
let root: string;
let host: PublishProject;
let chat: PublishProject;

function project(name: string, files: Record<string, string>, page?: string): PublishProject {
  const projectDir = join(root, name);
  const buildDir = join(root, 'dist', name);
  mkdirSync(projectDir, { recursive: true });
  writeFileSync(join(projectDir, 'package.json'), JSON.stringify({ name, version: '0.0.1' }));
  if (page !== undefined) {
    mkdirSync(join(projectDir, 'page'));
    writeFileSync(join(projectDir, 'page', 'index.html'), page);
  }
  for (const [file, body] of Object.entries(files)) {
    mkdirSync(join(buildDir, file, '..'), { recursive: true });
    writeFileSync(join(buildDir, file), body);
  }
  return { projectDir, buildDir };
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'publish-s3-'));
  host = project('host-app', { 'main.js': 'host', 'mf-stats.json': '{}' }, '<script type="module" src="%HOST_ENTRY%"></script>');
  chat = project('chat-app', { 'remoteEntry.js': 'chat', 'mf-manifest.json': '{}', 'chunks/a.js': 'a' });
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

const options = (overrides: { allowExisting?: boolean } = {}) => ({
  projects: [host, chat],
  versionSuffix: 'git-abc1234',
  allowExisting: overrides.allowExisting ?? false,
  stagingDir: join(root, 'staging'),
});

describe('publishS3', () => {
  it('uploads each build to <app-id>/<version>-<suffix>/ and the host page beside its bundle', async () => {
    const cdn = memoryCdn();
    const lines = await publishS3(cdn.store, options());
    expect([...cdn.objects.keys()].sort()).toEqual([
      'chat-app/0.0.1-git-abc1234/chunks/a.js',
      'chat-app/0.0.1-git-abc1234/mf-manifest.json',
      'chat-app/0.0.1-git-abc1234/remoteEntry.js',
      'host-app/0.0.1-git-abc1234/index.html',
      'host-app/0.0.1-git-abc1234/main.js',
    ]);
    expect(cdn.objects.get('host-app/0.0.1-git-abc1234/index.html')?.body).toBe(
      '<script type="module" src="/host-app/0.0.1-git-abc1234/main.js"></script>',
    );
    expect(lines).toEqual(['published host-app/0.0.1-git-abc1234/ (2 files)', 'published chat-app/0.0.1-git-abc1234/ (3 files)']);
  });

  it('never writes a live entry point', async () => {
    const cdn = memoryCdn();
    await publishS3(cdn.store, options());
    expect(cdn.objects.has('capstone/index.html')).toBe(false);
    expect(cdn.objects.has('registry.json')).toBe(false);
  });

  it('serves every file as immutable with its content type', async () => {
    const cdn = memoryCdn();
    await publishS3(cdn.store, options());
    for (const [key, object] of cdn.objects) {
      expect(object.headers.cacheControl).toBe(IMMUTABLE);
      const type = key.endsWith('.html') ? 'text/html' : key.endsWith('.json') ? 'application/json' : 'text/javascript';
      expect(object.headers.contentType).toBe(`${type}; charset=utf-8`);
    }
  });

  it('refuses a version already in the bucket before uploading anything, unless --allow-existing', async () => {
    const cdn = memoryCdn();
    await cdn.store.put('chat-app/0.0.1-git-abc1234/mf-manifest.json', '{}', { cacheControl: IMMUTABLE, contentType: 'application/json; charset=utf-8' });
    cdn.writes.length = 0;
    await expect(publishS3(cdn.store, options())).rejects.toThrow(
      'publish-s3: chat-app/0.0.1-git-abc1234/ is already in the bucket; versions are immutable (pass --allow-existing to overwrite)',
    );
    expect(cdn.writes).toEqual([]);
    await expect(publishS3(cdn.store, options({ allowExisting: true }))).resolves.toHaveLength(2);
  });

  it('fails when a project has not been built', async () => {
    rmSync(chat.buildDir, { recursive: true });
    await expect(publishS3(memoryCdn().store, options())).rejects.toThrow(`publish-s3: no build output at ${chat.buildDir}; run build first`);
  });
});
