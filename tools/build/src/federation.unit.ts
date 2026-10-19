import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { federationName, federationOptions } from './federation.ts';

let project: string;

beforeAll(() => {
  project = mkdtempSync(join(tmpdir(), 'tools-build-federation-'));
  mkdirSync(join(project, 'node_modules/react'), { recursive: true });
  writeFileSync(join(project, 'node_modules/react/package.json'), JSON.stringify({ name: 'react', version: '19.3.1' }));
});

afterAll(() => {
  rmSync(project, { recursive: true, force: true });
});

describe('federationName', () => {
  it.each([
    ['design-system-sample', 'design_system_sample'],
    ['@scope/app.v2', '_scope_app_v2'],
    ['plain_name', 'plain_name'],
  ])('%s → %s', (name, expected) => {
    expect(federationName(name)).toBe(expected);
  });
});

describe('federationOptions', () => {
  it('exposes the entry as ./mount and shares peer dependencies as singletons', () => {
    const options = federationOptions(
      { name: 'my-app', peerDependencies: { react: 'catalog:', 'react-dom': '^19.0.0' } },
      join(project, 'package.json'),
      '/abs/src/main.tsx',
    );
    expect(options).toEqual({
      name: 'my_app',
      filename: 'remoteEntry.js',
      exposes: { './mount': '/abs/src/main.tsx' },
      shared: {
        react: { singleton: true, requiredVersion: '^19.3.1' },
        'react-dom': { singleton: true, requiredVersion: '^19.0.0' },
      },
      manifest: true,
      dts: false,
    });
  });

  it('shares nothing without peer dependencies', () => {
    expect(federationOptions({ name: 'x' }, join(project, 'package.json'), '/e.tsx').shared).toEqual({});
  });
});
