import { dirname } from 'node:path';
import type { ModuleFederationOptions } from '@module-federation/vite';
import { installedVersion } from './plugins/deps.ts';

export interface FederatedPackage {
  name?: string;
  peerDependencies?: Record<string, string>;
}

/** Federation names must be valid identifiers: `design-system-sample` → `design_system_sample`. */
export function federationName(packageName: string): string {
  return packageName.replace(/[^a-zA-Z0-9_]/g, '_');
}

// Workspace protocols are not semver ranges; share against the installed major instead
function requiredVersion(pkg: string, range: string, projectDir: string): string {
  return /^(catalog|workspace|link):/.test(range) ? `^${installedVersion(pkg, projectDir)}` : range;
}

/**
 * A web micro-frontend exposes its entry as `./mount` and shares its `peerDependencies` (the
 * libraries the host provides, e.g. React); regular dependencies stay bundled.
 */
export function federationOptions(packageJson: FederatedPackage, packageFile: string, entry: string): ModuleFederationOptions {
  const projectDir = dirname(packageFile);
  const shared = Object.fromEntries(
    Object.entries(packageJson.peerDependencies ?? {}).map(([pkg, range]) => [
      pkg,
      { singleton: true, requiredVersion: requiredVersion(pkg, range, projectDir) },
    ]),
  );
  return {
    name: federationName(packageJson.name ?? 'app'),
    filename: 'remoteEntry.js',
    exposes: { './mount': entry },
    shared,
    manifest: true,
    dts: false,
  };
}
