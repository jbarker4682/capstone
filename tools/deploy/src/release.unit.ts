import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { release } from './release.ts';

let dir: string;
let cdn: string;
let registryFile: string;

function registry(location: string): string {
  return JSON.stringify({
    version: 1,
    entries: [{ id: 'sample', name: 'Sample', path: '/capstone/sample', location }],
  });
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'tools-deploy-'));
  cdn = join(dir, 'cdn');
  registryFile = join(dir, 'registry.json');
  mkdirSync(join(cdn, 'sample', '1.0.0'), { recursive: true });
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('release', () => {
  it('copies a valid registry to <cdn>/registry.json', () => {
    writeFileSync(registryFile, registry('/sample/1.0.0/'));
    expect(release({ registryFile, cdn })).toBe(join(cdn, 'registry.json'));
    expect(readFileSync(join(cdn, 'registry.json'), 'utf8')).toBe(registry('/sample/1.0.0/'));
  });

  it('allows locations on other origins without checking them', () => {
    writeFileSync(registryFile, registry('https://cdn.example.com/sample/2.0.0/'));
    expect(() => release({ registryFile, cdn })).not.toThrow();
  });

  it('refuses a local location that has not been published', () => {
    writeFileSync(registryFile, registry('/sample/2.0.0/'));
    expect(() => release({ registryFile, cdn })).toThrow(
      "release: entry 'sample' points at /sample/2.0.0/, which has not been published",
    );
  });

  it('reports registry validation messages and leaves the live registry alone', () => {
    writeFileSync(join(cdn, 'registry.json'), 'live');
    writeFileSync(registryFile, registry('/sample/1.0.0'));
    expect(() => release({ registryFile, cdn })).toThrow("registry: entry 'sample': location must be a URL ending in '/'");
    writeFileSync(registryFile, 'not json');
    expect(() => release({ registryFile, cdn })).toThrow('registry: expected { version: 1, entries: [...] }');
    expect(readFileSync(join(cdn, 'registry.json'), 'utf8')).toBe('live');
  });
});
