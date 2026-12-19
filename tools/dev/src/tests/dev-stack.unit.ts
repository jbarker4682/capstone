import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { appIdOf, devVersion, hashDirectory, planStack, rewriteLocations, writeHostPage } from '../dev-stack.ts';

describe('dev versions', () => {
  it('turns a package name into the CDN folder name', () => {
    expect(appIdOf('chat-app')).toBe('chat-app');
    expect(appIdOf('design-system-sample-app')).toBe('design-system-sample-app');
  });

  it('keeps the package version and adds the build hash', () => {
    expect(devVersion('0.0.2', 'abc123def456')).toBe('0.0.2-dev.abc123def456');
  });

  it('hashes the same files to the same value, and a changed file to another', () => {
    const dir = mkdtempSync(join(tmpdir(), 'dev-stack-'));
    mkdirSync(join(dir, 'nested'));
    writeFileSync(join(dir, 'b.js'), 'b');
    writeFileSync(join(dir, 'nested', 'a.js'), 'a');
    const first = hashDirectory(dir);
    expect(hashDirectory(dir)).toBe(first);
    expect(first).toMatch(/^[0-9a-f]{12}$/);
    writeFileSync(join(dir, 'b.js'), 'c');
    expect(hashDirectory(dir)).not.toBe(first);
  });

  it('refuses a missing build directory', () => {
    expect(() => hashDirectory(join(tmpdir(), 'dev-stack-missing'))).toThrow(/no build output/);
  });
});

describe('the gitignored registry', () => {
  const committed = {
    version: 1,
    auth: { kind: 'local' },
    entries: [
      { id: 'chat', location: '/chat-app/0.0.2/', config: { apiUrl: '/api/chat' } },
      { id: 'design-system-sample', location: '/design-system-sample-app/0.0.2/', description: 'sample' },
    ],
  };

  it('points the two micro-frontends at their dev versions and leaves the rest of the entry', () => {
    const rewritten = rewriteLocations(committed, {
      'chat-app': '0.0.2-dev.aaa',
      'design-system-sample-app': '0.0.2-dev.bbb',
      'host-app': '0.0.2-dev.ccc',
    });
    expect(rewritten).toEqual({
      version: 1,
      auth: { kind: 'local' },
      entries: [
        { id: 'chat', location: '/chat-app/0.0.2-dev.aaa/', config: { apiUrl: '/api/chat' } },
        { id: 'design-system-sample', location: '/design-system-sample-app/0.0.2-dev.bbb/', description: 'sample' },
      ],
    });
  });

  it('leaves a location whose app is not in the version map', () => {
    const rewritten = rewriteLocations({ entries: [{ id: 'other', location: '/other-app/1.0.0/' }] }, { 'chat-app': '0.0.2-dev.aaa' });
    expect(rewritten).toEqual({ entries: [{ id: 'other', location: '/other-app/1.0.0/' }] });
  });

  it('refuses a document with no entries', () => {
    expect(() => rewriteLocations({ version: 1 }, {})).toThrow(/no entries/);
  });
});

describe('the stack plan', () => {
  function writeApp(root: string, projectDir: string, name: string, body: string): void {
    const project = join(root, projectDir);
    const dist = join(root, 'dist', projectDir);
    mkdirSync(project, { recursive: true });
    mkdirSync(dist, { recursive: true });
    writeFileSync(join(project, 'package.json'), JSON.stringify({ name, version: '0.0.2' }));
    writeFileSync(join(dist, 'main.js'), body);
  }

  it('asks to publish a missing version folder and skips one that already exists', () => {
    const root = mkdtempSync(join(tmpdir(), 'dev-stack-plan-'));
    const cdn = join(root, 'dist', 'cdn');
    writeApp(root, 'apps/web/ui/chat/app', 'chat-app', 'chat');
    writeApp(root, 'apps/web/ui/design-system-sample/app', 'design-system-sample-app', 'sample');
    writeApp(root, 'apps/web/ui/host/app', 'host-app', 'host');
    writeApp(root, 'apps/platform/data-mcp/app', 'platform-data-mcp-app', 'data');
    writeApp(root, 'apps/platform/chat/app', 'platform-chat-app', 'chat-api');

    const first = planStack(root, cdn);
    expect(first.web.map((app) => app.publish)).toEqual([true, true, true]);
    expect(first.web.map((app) => app.publishArgs)).toEqual([[], [], ['--host']]);
    expect(first.web[0]?.version).toMatch(/^0\.0\.2-dev\.[0-9a-f]{12}$/);
    expect(first.platform.map((app) => app.service)).toEqual(['data-mcp', 'chat']);

    const chat = first.web[0];
    if (chat === undefined) {throw new Error('missing chat plan');}
    mkdirSync(join(cdn, chat.id, chat.version), { recursive: true });
    const second = planStack(root, cdn);
    expect(second.web[0]?.publish).toBe(false);
    expect(second.web[1]?.publish).toBe(true);
    expect(second.web[0]?.version).toBe(chat.version);
  });
});

describe('the host page', () => {
  it('points the shell at the given version, and a later call replaces that version', () => {
    const root = mkdtempSync(join(tmpdir(), 'dev-stack-host-'));
    const project = join(root, 'apps/web/ui/host/app');
    mkdirSync(join(project, 'page'), { recursive: true });
    writeFileSync(join(project, 'package.json'), JSON.stringify({ name: 'host-app', version: '0.0.2' }));
    writeFileSync(join(project, 'page', 'index.html'), '<script src="%HOST_ENTRY%"></script><meta content="%REGISTRY_URL%">');
    const cdn = join(root, 'dist', 'cdn');
    const page = writeHostPage(root, cdn, '0.0.2-dev.aaa');
    expect(readFileSync(page, 'utf8')).toBe('<script src="/host-app/0.0.2-dev.aaa/main.js"></script><meta content="/registry.json">');
    writeHostPage(root, cdn, '0.0.2-dev.bbb');
    expect(readFileSync(page, 'utf8')).toContain('/host-app/0.0.2-dev.bbb/main.js');
  });
});
