import { dirname, join, resolve } from 'node:path';
import { appId, buildDir, defaultCdn, findWorkspaceRoot } from './paths.ts';

const root = resolve(import.meta.dirname, '../../..');

describe('paths', () => {
  it('finds the workspace root and mirrors the project under dist', () => {
    expect(findWorkspaceRoot(import.meta.dirname)).toBe(root);
    expect(buildDir(join(root, 'apps/web/ui/host'), root)).toBe(join(root, 'dist/apps/web/ui/host'));
    expect(defaultCdn(root)).toBe(join(root, 'dist/cdn'));
  });

  it('rejects folders that are not projects inside the workspace', () => {
    expect(() => buildDir(root, root)).toThrow(/project folder inside the workspace/);
    expect(() => buildDir(dirname(root), root)).toThrow(/project folder inside the workspace/);
  });

  it('names the CDN folder after the federation name with dashes', () => {
    expect(appId('design-system-sample')).toBe('design-system-sample');
    expect(appId('my_app.v2')).toBe('my-app-v2');
  });
});
