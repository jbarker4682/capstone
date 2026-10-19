import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { publish, renderHostPage } from './publish.ts';

let dir: string;
let projectDir: string;
let build: string;
let cdn: string;

function write(path: string, content = ''): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

function filesIn(folder: string): string[] {
  return readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(folder, join(entry.parentPath, entry.name)).replaceAll('\\', '/'))
    .sort();
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'tools-deploy-'));
  projectDir = join(dir, 'project');
  build = join(dir, 'build');
  cdn = join(dir, 'cdn');
  write(join(projectDir, 'package.json'), JSON.stringify({ name: 'sample_app', version: '1.2.3' }));
  for (const file of ['main.js', 'remoteEntry.js', 'chunks/form-a.js', 'mf-manifest.json', 'mf-stats.json', '.vite/manifest.json']) {
    write(join(build, file), file);
  }
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('publish', () => {
  it('copies only the CDN-served files into <cdn>/<app-id>/<version>', () => {
    const target = publish({ projectDir, buildDir: build, cdn });
    expect(target).toBe(join(cdn, 'sample-app', '1.2.3'));
    expect(filesIn(target)).toEqual(['chunks/form-a.js', 'main.js', 'mf-manifest.json', 'remoteEntry.js']);
    expect(readFileSync(join(target, 'chunks/form-a.js'), 'utf8')).toBe('chunks/form-a.js');
  });

  it('uses --version over the package version', () => {
    expect(publish({ projectDir, buildDir: build, cdn, version: '9.9.9' })).toBe(join(cdn, 'sample-app', '9.9.9'));
  });

  it('refuses to overwrite a published version', () => {
    publish({ projectDir, buildDir: build, cdn });
    write(join(build, 'main.js'), 'changed');
    expect(() => publish({ projectDir, buildDir: build, cdn })).toThrow(
      `publish: ${join(cdn, 'sample-app', '1.2.3')} already exists; versions are immutable (bump package.json version)`,
    );
    expect(readFileSync(join(cdn, 'sample-app', '1.2.3', 'main.js'), 'utf8')).toBe('main.js');
  });

  it('fails without build output', () => {
    rmSync(build, { recursive: true });
    expect(() => publish({ projectDir, buildDir: build, cdn })).toThrow(`publish: no build output at ${build}; run build first`);
  });

  it('writes the host page pointing at this version and the registry', () => {
    write(join(projectDir, 'page', 'index.html'), '<script src="%HOST_ENTRY%"></script><meta content="%REGISTRY_URL%">');
    publish({ projectDir, buildDir: build, cdn, host: true });
    expect(readFileSync(join(cdn, 'capstone', 'index.html'), 'utf8')).toBe(
      '<script src="/sample-app/1.2.3/main.js"></script><meta content="/registry.json">',
    );
  });

  it('publishes nothing for the host when its page is missing', () => {
    expect(() => publish({ projectDir, buildDir: build, cdn, host: true })).toThrow(/publish: no host page at/);
    expect(existsSync(join(cdn, 'sample-app'))).toBe(false);
  });
});

describe('renderHostPage', () => {
  it('fills every placeholder', () => {
    expect(renderHostPage('%HOST_ENTRY% %HOST_ENTRY% %REGISTRY_URL%', '/h/1/main.js', '/r.json')).toBe('/h/1/main.js /h/1/main.js /r.json');
  });
});
