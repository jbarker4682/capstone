import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';

/** The CDN folder name: the package name with every non-alphanumeric run turned into `-`. */
export function appIdOf(packageName: string): string {
  return packageName.replace(/[^a-zA-Z0-9_]/g, '_').replaceAll('_', '-');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readPackageVersion(projectDir: string): string {
  const version = readStringField(projectDir, 'version');
  if (version === undefined) {throw new Error(`dev-stack: no version in ${projectDir}/package.json`);}
  return version;
}

function readStringField(projectDir: string, field: string): string | undefined {
  const manifest: unknown = JSON.parse(readFileSync(join(projectDir, 'package.json'), 'utf8'));
  if (!isRecord(manifest)) {return undefined;}
  const value = manifest[field];
  return typeof value === 'string' && value !== '' ? value : undefined;
}

/** Twelve hex characters of a hash of every file under `dir`, paths sorted so the hash does not depend on order. */
export function hashDirectory(dir: string): string {
  if (!existsSync(dir)) {throw new Error(`dev-stack: no build output at ${dir}; run build first`);}
  const files = readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(dir, join(entry.parentPath, entry.name)))
    .sort();
  if (files.length === 0) {throw new Error(`dev-stack: no build output at ${dir}; run build first`);}
  const hash = createHash('sha256');
  for (const file of files) {
    hash.update(file);
    hash.update('\0');
    hash.update(readFileSync(join(dir, file)));
    hash.update('\0');
  }
  return hash.digest('hex').slice(0, 12);
}

/** A version folder name publish will not overwrite, and that package.json does not have to change to produce. */
export function devVersion(packageVersion: string, hash: string): string {
  return `${packageVersion}-dev.${hash}`;
}

interface WebApp {
  readonly projectDir: string;
  readonly host: boolean;
}

interface PlatformApp {
  readonly service: string;
  readonly projectDir: string;
}

interface WebPlan {
  readonly projectDir: string;
  readonly id: string;
  readonly host: boolean;
  /** Extra arguments for `publish`, taken from the app record. Empty when the app is not the host. */
  readonly publishArgs: readonly string[];
  readonly version: string;
  readonly hash: string;
  readonly publish: boolean;
}

interface PlatformPlan {
  readonly service: string;
  readonly projectDir: string;
  readonly dist: string;
  readonly hash: string;
}

export interface StackPlan {
  readonly web: readonly WebPlan[];
  readonly platform: readonly PlatformPlan[];
}

const WEB: readonly WebApp[] = [
  { projectDir: 'apps/web/ui/chat/app', host: false },
  { projectDir: 'apps/web/ui/design-system-sample/app', host: false },
  { projectDir: 'apps/web/ui/host/app', host: true },
];

const PLATFORM: readonly PlatformApp[] = [
  { service: 'data-mcp', projectDir: 'apps/platform/data-mcp/app' },
  { service: 'chat', projectDir: 'apps/platform/chat/app' },
];

const HOST_PUBLISH_ARGS: readonly string[] = ['--host'];
const HOST_PROJECT = 'apps/web/ui/host/app';
const REGISTRY_URL = '/registry.json';

/** The host page publish would write. The version folder stays untouched. */
function renderDevHostPage(template: string, appId: string, version: string): string {
  return template.replaceAll('%HOST_ENTRY%', `/${appId}/${version}/main.js`).replaceAll('%REGISTRY_URL%', REGISTRY_URL);
}

/** Rewrites `capstone/index.html` so the shell loads this host version. Safe to run again. */
export function writeHostPage(root: string, cdn: string, version: string): string {
  const projectDir = join(root, HOST_PROJECT);
  const name = readStringField(projectDir, 'name');
  if (name === undefined) {throw new Error(`dev-stack: no name in ${projectDir}/package.json`);}
  const templatePath = join(projectDir, 'page', 'index.html');
  if (!existsSync(templatePath)) {throw new Error(`dev-stack: no host page at ${templatePath}`);}
  const page = join(cdn, 'capstone', 'index.html');
  mkdirSync(dirname(page), { recursive: true });
  writeFileSync(page, renderDevHostPage(readFileSync(templatePath, 'utf8'), appIdOf(name), version));
  return page;
}

function buildDir(root: string, projectDir: string): string {
  return join(root, 'dist', projectDir);
}

/** What to publish, and the hashes the service tabs compare with the last launch. */
export function planStack(root: string, cdn: string): StackPlan {
  const web = WEB.map((app): WebPlan => {
    const projectDir = join(root, app.projectDir);
    const name = readStringField(projectDir, 'name');
    if (name === undefined) {throw new Error(`dev-stack: no name in ${projectDir}/package.json`);}
    const id = appIdOf(name);
    const hash = hashDirectory(buildDir(root, app.projectDir));
    const version = devVersion(readPackageVersion(projectDir), hash);
    return {
      projectDir: app.projectDir,
      id,
      host: app.host,
      publishArgs: app.host ? HOST_PUBLISH_ARGS : [],
      version,
      hash,
      publish: !existsSync(join(cdn, id, version)),
    };
  });
  const platform = PLATFORM.map((app): PlatformPlan => {
    const dist = join('dist', app.projectDir);
    return { service: app.service, projectDir: app.projectDir, dist, hash: hashDirectory(join(root, dist)) };
  });
  return { web, platform };
}

/**
 * Copy of a registry document whose same-origin locations use the dev versions.
 * Entries for apps that are not in `versions` stay as they are. The host is not an entry.
 */
export function rewriteLocations(document: unknown, versions: Readonly<Record<string, string>>): Record<string, unknown> {
  if (!isRecord(document) || !Array.isArray(document['entries'])) {throw new Error('dev-stack: registry has no entries');}
  return { ...document, entries: document['entries'].map((entry: unknown) => rewriteEntry(entry, versions)) };
}

function rewriteEntry(entry: unknown, versions: Readonly<Record<string, string>>): unknown {
  if (!isRecord(entry) || typeof entry['location'] !== 'string') {return entry;}
  const id = entry['location'].split('/')[1];
  if (id === undefined || id === '') {return entry;}
  const version = versions[id];
  if (version === undefined) {return entry;}
  return { ...entry, location: `/${id}/${version}/` };
}
