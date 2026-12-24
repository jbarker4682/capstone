import { relative } from 'node:path';
import type { ExternalUse } from './plugins/deps.ts';

export interface AppPackage {
  name?: string;
  version?: string;
}

export interface Manifest {
  name: string;
  version: string;
  private: true;
  type: 'module';
  main: 'main.js';
  dependencies: Record<string, string>;
}

export function collectDependencies(uses: Iterable<ExternalUse>, root: string): Record<string, string> {
  const seen = new Map<string, ExternalUse>();
  for (const use of uses) {
    const first = seen.get(use.pkg);
    if (!first) {seen.set(use.pkg, use);}
    else if (first.version !== use.version) {
      throw new Error(
        `'${use.pkg}' resolves to ${first.version} for ${relative(root, first.owner)} and ${use.version} for ${relative(root, use.owner)}; align the versions`,
      );
    }
  }
  const names = [...seen.keys()].sort();
  return Object.fromEntries(names.map((name) => [name, seen.get(name)?.version ?? '']));
}

export function createManifest(app: AppPackage, dependencies: Record<string, string>): Manifest {
  return {
    name: app.name ?? 'app',
    version: app.version ?? '0.0.0',
    private: true,
    type: 'module',
    main: 'main.js',
    dependencies,
  };
}
