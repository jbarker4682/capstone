import { collectDependencies, createManifest } from './manifest.ts';

const root = '/repo';
const app = '/repo/apps/platform/svc/package.json';
const lib = '/repo/libs/shared/package.json';

describe('collectDependencies', () => {
  it('lists each package once, sorted, at its exact installed version', () => {
    const uses = [
      { pkg: 'zod', version: '4.6.5', owner: app },
      { pkg: '@modelcontextprotocol/sdk', version: '1.32.1', owner: app },
      { pkg: 'zod', version: '4.6.5', owner: lib },
    ];
    const dependencies = collectDependencies(uses, root);
    expect(dependencies).toEqual({ '@modelcontextprotocol/sdk': '1.32.1', zod: '4.6.5' });
    expect(Object.keys(dependencies)).toEqual(['@modelcontextprotocol/sdk', 'zod']);
  });

  it('rejects two installed versions of one package, naming both owners', () => {
    const uses = [
      { pkg: 'zod', version: '4.6.5', owner: app },
      { pkg: 'zod', version: '3.25.0', owner: lib },
    ];
    expect(() => collectDependencies(uses, root)).toThrow(
      "'zod' resolves to 4.6.5 for apps/platform/svc/package.json and 3.25.0 for libs/shared/package.json; align the versions",
    );
  });
});

describe('createManifest', () => {
  it('describes a private ES module app run from main.js', () => {
    expect(createManifest({ name: 'svc', version: '1.0.0' }, { zod: '4.6.5' })).toEqual({
      name: 'svc',
      version: '1.0.0',
      private: true,
      type: 'module',
      main: 'main.js',
      dependencies: { zod: '4.6.5' },
    });
  });
});
