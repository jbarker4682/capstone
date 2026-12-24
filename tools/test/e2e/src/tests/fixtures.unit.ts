import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildFixtures, fixtureFolders } from '../fixtures.ts';

let project: string;

function fixture(name: string, withManifest = true): string {
  const dir = join(project, 'fixtures', name);
  mkdirSync(dir, { recursive: true });
  if (withManifest) {writeFileSync(join(dir, 'package.json'), '{}');}
  return dir;
}

beforeEach(() => {
  project = mkdtempSync(join(tmpdir(), 'tools-test-e2e-fixtures-'));
});

afterEach(() => {
  rmSync(project, { recursive: true, force: true });
});

describe('buildFixtures', () => {
  it('builds every fixture folder that holds a package.json with build web', () => {
    const a = fixture('a');
    const b = fixture('b');
    fixture('assets', false);
    writeFileSync(join(project, 'fixtures', 'registry.json'), '{}');
    const run = vi.fn();

    buildFixtures(project, run);

    expect(run.mock.calls).toEqual([
      ['build', ['web'], a],
      ['build', ['web'], b],
    ]);
  });

  it('does nothing when the project has no fixtures', () => {
    const run = vi.fn();
    buildFixtures(project, run);
    expect(fixtureFolders(project)).toEqual([]);
    expect(run).not.toHaveBeenCalled();
  });

  it('names the folder whose build failed', () => {
    fixture('broken');
    const run = vi.fn(() => {
      throw new Error('exit 1');
    });
    expect(() => buildFixtures(project, run)).toThrow('e2e-fixtures: build failed in fixtures/broken: exit 1');
  });
});
