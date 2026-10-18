import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { findWorkspaceRoot, outputDir } from './paths.ts';

const root = resolve(import.meta.dirname, '../../..');

describe('findWorkspaceRoot', () => {
  it('finds the folder holding nx.json', () => {
    expect(findWorkspaceRoot(import.meta.dirname)).toBe(root);
    expect(existsSync(join(root, 'nx.json'))).toBe(true);
  });

  it('throws when no nx.json is above', () => {
    expect(() => findWorkspaceRoot(dirname(root))).toThrow(/no nx.json found/);
  });
});

describe('outputDir', () => {
  it('mirrors the project root under dist', () => {
    expect(outputDir(join(root, 'tools/build/fixtures/web'), root)).toBe(join(root, 'dist/tools/build/fixtures/web'));
  });

  it('rejects the workspace root and folders outside it', () => {
    expect(() => outputDir(root, root)).toThrow(/project folder inside the workspace/);
    expect(() => outputDir(dirname(root), root)).toThrow(/project folder inside the workspace/);
  });
});
