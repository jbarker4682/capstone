import { existsSync } from 'node:fs';
import { isAbsolute, join, normalize, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

export type AppType = 'web' | 'node' | 'package';

/** A file or folder copied into the output: `from` any path (absolute, or relative to the project), `to` inside the output. */
export interface FileCopy {
  from: string;
  to: string;
}

export interface BuildConfig {
  /** Project-relative entry file. Default: `src/main.tsx` (web), `src/main.ts` (node), `src/index.ts` (package). */
  entry?: string;
  /** Web only: lazy chunk group name → project-relative folders/files. Emits `chunks/<name>-<hash>.js`. */
  chunks?: Record<string, string[]>;
  /** Web only: assets up to this many bytes are inlined; larger ones fail the build. Default 8192. */
  assetInlineLimit?: number;
  /** Web only: build as a federated micro-frontend exposing `./mount`. Default true; the host sets false. */
  federation?: boolean;
  /** Node only: bundle npm packages into `main.js` too (except `external`), so the output runs without an install. Default false. */
  bundleDependencies?: boolean;
  /**
   * Node only: packages left out of the bundle even with `bundleDependencies`. The output `package.json` lists one
   * only when workspace source imports it; a package reached only through another package (e.g. `pg-native` through
   * `pg`) is not installed, so it has no version to list. Default [].
   */
  external?: string[];
  /**
   * Node only: files or folders copied into the output. A string is project-relative and lands at the same path beside
   * `main.js`; `{ from, to }` copies `from` (e.g. another project's folder) to `to` inside the output. Default [].
   */
  files?: (string | FileCopy)[];
}

export interface ResolvedConfig {
  type: AppType;
  cwd: string;
  entry: string;
  chunks: { name: string; paths: string[] }[];
  assetInlineLimit: number;
  federation: boolean;
  bundleDependencies: boolean;
  external: string[];
  /** `from` absolute; `to` relative to the output folder. */
  files: FileCopy[];
}

export const USAGE = 'usage: build <web|node|package>';
export const CONFIG_FILE = 'build.config.ts';

const FIELDS = new Set(['entry', 'chunks', 'assetInlineLimit', 'federation', 'bundleDependencies', 'external', 'files']);
const WEB_ONLY = new Set(['chunks', 'assetInlineLimit', 'federation']);
const NODE_ONLY = new Set(['bundleDependencies', 'external', 'files']);
const CHUNK_NAME = /^[a-z0-9-]+$/;
const DEFAULT_ENTRY: Record<AppType, string> = { web: 'src/main.tsx', node: 'src/main.ts', package: 'src/index.ts' };

export function defineBuildConfig(config: BuildConfig): BuildConfig {
  return config;
}

export function parseAppType(args: readonly string[]): AppType {
  const [type, ...rest] = args;
  if ((type === 'web' || type === 'node' || type === 'package') && rest.length === 0) return type;
  throw new Error(USAGE);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isStrings(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function isStringList(value: unknown): value is string[] {
  return isStrings(value) && value.length > 0;
}

function isFileEntry(value: unknown): value is string | FileCopy {
  if (typeof value === 'string') return true;
  return (
    isRecord(value) &&
    Object.keys(value).every((key) => key === 'from' || key === 'to') &&
    typeof value['from'] === 'string' &&
    typeof value['to'] === 'string'
  );
}

// A destination must stay inside the output folder, so a config can never write beside it or over the folder itself
function insideOutput(to: string): boolean {
  const path = normalize(to);
  return !isAbsolute(path) && path !== '.' && path !== '..' && !path.startsWith(`..${sep}`);
}

export function validateConfig(type: AppType, cwd: string, raw: unknown = {}): ResolvedConfig {
  const fail = (detail: string): never => {
    throw new Error(`${CONFIG_FILE}: ${detail}`);
  };
  if (!isRecord(raw)) return fail("'config' must be an object");
  for (const field of Object.keys(raw)) {
    if (!FIELDS.has(field)) fail(`unknown field '${field}'`);
    if (type !== 'web' && WEB_ONLY.has(field)) fail(`'${field}' is only supported for web builds`);
    if (type !== 'node' && NODE_ONLY.has(field)) fail(`'${field}' is only supported for node builds`);
  }

  const {
    entry = DEFAULT_ENTRY[type],
    chunks = {},
    assetInlineLimit = 8192,
    federation = type === 'web',
    bundleDependencies = false,
    external = [],
    files = [],
  } = raw;
  if (typeof entry !== 'string') return fail("'entry' must be a string");
  if (!isRecord(chunks)) return fail("'chunks' must be an object");
  if (typeof assetInlineLimit !== 'number' || !(assetInlineLimit >= 0)) {
    return fail("'assetInlineLimit' must be a non-negative number");
  }
  if (typeof federation !== 'boolean') return fail("'federation' must be true or false");
  if (typeof bundleDependencies !== 'boolean') return fail("'bundleDependencies' must be true or false");
  if (!isStrings(external)) return fail("'external' must be a list of package names");
  if (!Array.isArray(files) || !files.every(isFileEntry)) {
    return fail("'files' must be a list of project paths or { from, to } entries");
  }
  const copies = files.map((file): FileCopy => (typeof file === 'string' ? { from: file, to: file } : file));
  const outside = copies.find((copy) => !insideOutput(copy.to));
  if (outside !== undefined) fail(`'files' destination '${outside.to}' must be a path inside the output folder`);
  const groups = Object.entries(chunks).map(([name, paths]) => {
    if (!CHUNK_NAME.test(name)) fail(`chunk name '${name}' must match [a-z0-9-]+`);
    if (!isStringList(paths)) return fail(`'chunks.${name}' must be a non-empty list of project paths`);
    return { name, paths: paths.map((path) => resolve(cwd, path)) };
  });

  const entryFile = resolve(cwd, entry);
  if (!existsSync(entryFile)) throw new Error(`entry '${entry}' does not exist`);
  const missing = copies.find((copy) => !existsSync(resolve(cwd, copy.from)));
  if (missing !== undefined) throw new Error(`file '${missing.from}' does not exist`);
  return {
    type,
    cwd,
    entry: entryFile,
    chunks: groups,
    assetInlineLimit,
    federation,
    bundleDependencies,
    external,
    files: copies.map((copy) => ({ from: resolve(cwd, copy.from), to: normalize(copy.to) })),
  };
}

export async function resolveConfig(type: AppType, cwd: string): Promise<ResolvedConfig> {
  const file = join(cwd, CONFIG_FILE);
  if (!existsSync(file)) return validateConfig(type, cwd);
  const loaded: Record<string, unknown> = await import(pathToFileURL(file).href);
  if (!('config' in loaded)) throw new Error(`${CONFIG_FILE} must export a named 'config'`);
  return validateConfig(type, cwd, loaded['config']);
}
