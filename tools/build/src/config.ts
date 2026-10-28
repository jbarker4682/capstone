import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export type AppType = 'web' | 'node' | 'package';

export interface BuildConfig {
  /** Project-relative entry file. Default: `src/main.tsx` (web), `src/main.ts` (node), `src/index.ts` (package). */
  entry?: string;
  /** Web only: lazy chunk group name → project-relative folders/files. Emits `chunks/<name>-<hash>.js`. */
  chunks?: Record<string, string[]>;
  /** Web only: assets up to this many bytes are inlined; larger ones fail the build. Default 8192. */
  assetInlineLimit?: number;
  /** Web only: build as a federated micro-frontend exposing `./mount`. Default true; the host sets false. */
  federation?: boolean;
}

export interface ResolvedConfig {
  type: AppType;
  cwd: string;
  entry: string;
  chunks: { name: string; paths: string[] }[];
  assetInlineLimit: number;
  federation: boolean;
}

export const USAGE = 'usage: build <web|node|package>';
export const CONFIG_FILE = 'build.config.ts';

const FIELDS = new Set(['entry', 'chunks', 'assetInlineLimit', 'federation']);
const WEB_ONLY = new Set(['chunks', 'assetInlineLimit', 'federation']);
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

function isStringList(value: unknown): value is string[] {
  return Array.isArray(value) && value.length > 0 && value.every((item) => typeof item === 'string');
}

export function validateConfig(type: AppType, cwd: string, raw: unknown = {}): ResolvedConfig {
  const fail = (detail: string): never => {
    throw new Error(`${CONFIG_FILE}: ${detail}`);
  };
  if (!isRecord(raw)) return fail("'config' must be an object");
  for (const field of Object.keys(raw)) {
    if (!FIELDS.has(field)) fail(`unknown field '${field}'`);
    if (type !== 'web' && WEB_ONLY.has(field)) fail(`'${field}' is only supported for web builds`);
  }

  const { entry = DEFAULT_ENTRY[type], chunks = {}, assetInlineLimit = 8192, federation = type === 'web' } = raw;
  if (typeof entry !== 'string') return fail("'entry' must be a string");
  if (!isRecord(chunks)) return fail("'chunks' must be an object");
  if (typeof assetInlineLimit !== 'number' || !(assetInlineLimit >= 0)) {
    return fail("'assetInlineLimit' must be a non-negative number");
  }
  if (typeof federation !== 'boolean') return fail("'federation' must be true or false");
  const groups = Object.entries(chunks).map(([name, paths]) => {
    if (!CHUNK_NAME.test(name)) fail(`chunk name '${name}' must match [a-z0-9-]+`);
    if (!isStringList(paths)) return fail(`'chunks.${name}' must be a non-empty list of project paths`);
    return { name, paths: paths.map((path) => resolve(cwd, path)) };
  });

  const entryFile = resolve(cwd, entry);
  if (!existsSync(entryFile)) throw new Error(`entry '${entry}' does not exist`);
  return { type, cwd, entry: entryFile, chunks: groups, assetInlineLimit, federation };
}

export async function resolveConfig(type: AppType, cwd: string): Promise<ResolvedConfig> {
  const file = join(cwd, CONFIG_FILE);
  if (!existsSync(file)) return validateConfig(type, cwd);
  const loaded: Record<string, unknown> = await import(pathToFileURL(file).href);
  if (!('config' in loaded)) throw new Error(`${CONFIG_FILE} must export a named 'config'`);
  return validateConfig(type, cwd, loaded['config']);
}
