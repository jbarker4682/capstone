import { existsSync, readFileSync } from 'node:fs';
import { isBuiltin } from 'node:module';
import { dirname, join, relative } from 'node:path';
import type { Plugin } from 'vite';
import type { AppType } from '../config.ts';

interface PackageJson {
  name?: string;
  version?: string;
  dependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
}

/** One external package import in a node build; `owner` is the importing package's package.json. */
export interface ExternalUse {
  pkg: string;
  version: string;
  owner: string;
}

export type ImportDecision =
  | { kind: 'skip' }
  | { kind: 'bundle' }
  | { kind: 'external'; use?: ExternalUse }
  | { kind: 'error'; message: string };

const SOURCE_LINKS = ['workspace:', 'link:'];

function readPackageJson(file: string): PackageJson {
  return JSON.parse(readFileSync(file, 'utf8')) as PackageJson;
}

export function packageName(specifier: string): string {
  const [first = '', second = ''] = specifier.split('/');
  return first.startsWith('@') ? `${first}/${second}` : first;
}

export function nearestPackageJson(file: string): string {
  for (let dir = dirname(file); ; dir = dirname(dir)) {
    const candidate = join(dir, 'package.json');
    if (existsSync(candidate)) return candidate;
    if (dirname(dir) === dir) throw new Error(`no package.json found above ${file}`);
  }
}

export function installedVersion(pkg: string, fromDir: string): string {
  for (let dir = fromDir; ; dir = dirname(dir)) {
    const candidate = join(dir, 'node_modules', pkg, 'package.json');
    if (existsSync(candidate)) return readPackageJson(candidate).version ?? '0.0.0';
    if (dirname(dir) === dir) throw new Error(`'${pkg}' is not installed for ${fromDir}`);
  }
}

// Only bare imports written in workspace source are checked; packages' own imports are their business
function isChecked(source: string, importer: string | undefined): importer is string {
  if (!importer || importer.startsWith('\0') || importer.includes('/node_modules/')) return false;
  if (source.startsWith('.') || source.startsWith('/') || source.startsWith('\0') || source.startsWith('#')) return false;
  return isBuiltin(source) || !/^[a-z][a-z0-9+.-]*:/i.test(source);
}

export function classifyImport(
  source: string,
  importer: string | undefined,
  type: AppType,
  root: string,
): ImportDecision {
  if (!isChecked(source, importer)) return { kind: 'skip' };
  const file = importer.split('?')[0] ?? importer;
  if (isBuiltin(source)) {
    return type === 'node'
      ? { kind: 'external' }
      : { kind: 'error', message: `Node built-in '${source}' imported by ${relative(root, file)} in a web build` };
  }

  const pkg = packageName(source);
  const owner = nearestPackageJson(file);
  const manifest = readPackageJson(owner);
  if (manifest.name === pkg) return { kind: 'skip' };
  // Libraries declare packages the app provides (e.g. React) as peers; those count as declared too
  const range = manifest.dependencies?.[pkg] ?? manifest.peerDependencies?.[pkg];
  if (range === undefined) {
    return {
      kind: 'error',
      message: `'${pkg}' is imported by ${relative(root, file)} but not declared in dependencies of ${relative(root, owner)}`,
    };
  }
  if (type === 'web' || SOURCE_LINKS.some((prefix) => range.startsWith(prefix))) return { kind: 'bundle' };
  return { kind: 'external', use: { pkg, version: installedVersion(pkg, dirname(owner)), owner } };
}

export function depsPlugin(type: AppType, root: string, onExternal: (use: ExternalUse) => void = () => {}): Plugin {
  return {
    name: 'tools-build:deps',
    enforce: 'pre',
    resolveId(source, importer) {
      const decision = classifyImport(source, importer, type, root);
      if (decision.kind === 'error') return this.error(decision.message);
      if (decision.kind !== 'external') return null;
      if (decision.use) onExternal(decision.use);
      return { id: source, external: true };
    },
  };
}
