import { existsSync, readFileSync } from 'node:fs';
import { isBuiltin } from 'node:module';
import { dirname, join, relative } from 'node:path';
import type { Plugin } from 'vite';
import type { AppType } from '../config.ts';

/** A package's runtime tag, which sets what it may import (spec 009 contracts/package-tooling.md). */
export type PackageRuntime = 'node' | 'browser' | 'agnostic';

interface PackageJson {
  name?: string;
  version?: string;
  dependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  nx?: { tags?: string[] };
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

/** Node builds only: whether npm packages are bundled, and which stay out anyway (`build.config.ts`). */
export interface Bundling {
  bundleDependencies: boolean;
  external: readonly string[];
}

const NO_BUNDLING: Bundling = { bundleDependencies: false, external: [] };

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
    if (existsSync(candidate)) {return candidate;}
    if (dirname(dir) === dir) {throw new Error(`no package.json found above ${file}`);}
  }
}

function installedManifest(pkg: string, fromDir: string): PackageJson {
  for (let dir = fromDir; ; dir = dirname(dir)) {
    const candidate = join(dir, 'node_modules', pkg, 'package.json');
    if (existsSync(candidate)) {return readPackageJson(candidate);}
    if (dirname(dir) === dir) {throw new Error(`'${pkg}' is not installed for ${fromDir}`);}
  }
}

export function installedVersion(pkg: string, fromDir: string): string {
  return installedManifest(pkg, fromDir).version ?? '0.0.0';
}

// Only bare imports written in workspace source are checked; packages' own imports are their business
function isChecked(source: string, importer: string | undefined): importer is string {
  if (!importer || importer.startsWith('\0') || importer.includes('/node_modules/')) {return false;}
  if (source.startsWith('.') || source.startsWith('/') || source.startsWith('\0') || source.startsWith('#')) {return false;}
  return isBuiltin(source) || !/^[a-z][a-z0-9+.-]*:/i.test(source);
}

function builtinDecision(source: string, file: string, type: AppType, runtime: PackageRuntime): ImportDecision {
  if (type === 'node' || (type === 'package' && runtime === 'node')) {return { kind: 'external' };}
  const build = type === 'web' ? 'a web build' : `a ${runtime} package`;
  return { kind: 'error', message: `Node built-in '${source}' imported by ${file} in ${build}` };
}

// A package is installed on its own, so it imports only published packages; everything it declares stays external
function packageDecision(pkg: string, range: string, file: string, owner: string): ImportDecision {
  if (!SOURCE_LINKS.some((prefix) => range.startsWith(prefix))) {return { kind: 'external' };}
  if (installedManifest(pkg, dirname(owner)).nx?.tags?.includes('type:package')) {return { kind: 'external' };}
  return {
    kind: 'error',
    message: `'${pkg}' imported by ${file} is a workspace library or app; a package can depend only on other packages`,
  };
}

export function classifyImport(
  source: string,
  importer: string | undefined,
  type: AppType,
  root: string,
  runtime: PackageRuntime = 'node',
  bundling: Bundling = NO_BUNDLING,
): ImportDecision {
  if (!isChecked(source, importer)) {return { kind: 'skip' };}
  const file = importer.split('?')[0] ?? importer;
  if (isBuiltin(source)) {return builtinDecision(source, relative(root, file), type, runtime);}

  const pkg = packageName(source);
  const owner = nearestPackageJson(file);
  const manifest = readPackageJson(owner);
  if (manifest.name === pkg) {return { kind: 'skip' };}
  // Libraries declare packages the app provides (e.g. React) as peers; those count as declared too
  const range = manifest.dependencies?.[pkg] ?? manifest.peerDependencies?.[pkg];
  if (range === undefined) {
    return {
      kind: 'error',
      message: `'${pkg}' is imported by ${relative(root, file)} but not declared in dependencies of ${relative(root, owner)}`,
    };
  }
  if (type === 'package') {return packageDecision(pkg, range, relative(root, file), owner);}
  if (type === 'web' || SOURCE_LINKS.some((prefix) => range.startsWith(prefix))) {return { kind: 'bundle' };}
  if (bundling.bundleDependencies && !bundling.external.includes(pkg)) {return { kind: 'bundle' };}
  return { kind: 'external', use: { pkg, version: installedVersion(pkg, dirname(owner)), owner } };
}

export function depsPlugin(
  type: AppType,
  root: string,
  onExternal: (use: ExternalUse) => void = () => {},
  runtime: PackageRuntime = 'node',
  bundling: Bundling = NO_BUNDLING,
): Plugin {
  return {
    name: 'tools-build:deps',
    enforce: 'pre',
    resolveId(source, importer) {
      const decision = classifyImport(source, importer, type, root, runtime, bundling);
      if (decision.kind === 'error') {return this.error(decision.message);}
      if (decision.kind !== 'external') {return null;}
      if (decision.use) {onExternal(decision.use);}
      return { id: source, external: true };
    },
  };
}
