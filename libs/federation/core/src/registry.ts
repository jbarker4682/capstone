import { z } from 'zod';

export interface RegistryEntry {
  id: string;
  name: string;
  path: string;
  location: string;
  description?: string;
  /** Settings passed to the micro-frontend's `mount` (e.g. `apiUrl`); public, never secrets (spec 011 FR-021). */
  config?: Readonly<Record<string, string>>;
}

/**
 * The host's sign-in option and its settings (spec 014), all public. `kind` is a key of the host's sign-in table;
 * only the option it picks reads `settings` (contracts/auth-and-api.md section 1).
 */
export interface RegistryAuth {
  kind: string;
  settings?: unknown;
}

export interface Registry {
  version: 1;
  /** Shared libraries the host provides (name → version); informational. */
  shared: Record<string, string>;
  entries: RegistryEntry[];
  /** Absent in non-auth e2e runs: the host then uses its default option, which shows the workspace ungated. */
  auth?: RegistryAuth;
}

const ENTRY_FIELDS = ['id', 'name', 'path', 'location', 'description', 'config'] as const;
const ID = /^[a-z0-9-]+$/;
const PATH = /^\/capstone(\/[a-z0-9-]+)+$/;
const CONFIG_KEY = /^[a-zA-Z][a-zA-Z0-9]*$/;
const CONFIG_MAX_KEYS = 20;

const documentSchema = z.strictObject({
  version: z.literal(1),
  shared: z.record(z.string(), z.string()).optional(),
  entries: z.array(z.unknown()),
  auth: z.unknown().optional(),
});

function fail(message: string): never {
  throw new Error(`registry: ${message}`);
}

/** The value as an absolute http(s) URL, or undefined. */
function httpUrl(value: string): URL | undefined {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url : undefined;
  } catch {
    return undefined;
  }
}

export function isLocation(value: string): boolean {
  if (!value.endsWith('/')) return false;
  if (value.startsWith('/')) return !value.startsWith('//');
  return httpUrl(value) !== undefined;
}

const authSchema = z.strictObject({ kind: z.string().regex(ID), settings: z.unknown().optional() });

// Only the shape: the option that kind names checks its own settings (critique R5-C16)
function parseAuth(raw: unknown): RegistryAuth {
  const parsed = authSchema.safeParse(raw);
  if (!parsed.success) return fail('auth must be { kind, settings }, kind matching [a-z0-9-]+');
  const { kind, settings } = parsed.data;
  return settings === undefined ? { kind } : { kind, settings };
}

function parseConfig(raw: unknown, prefix: string): Record<string, string> {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return fail(`${prefix}config must be an object`);
  const entries = Object.entries(raw);
  if (entries.length > CONFIG_MAX_KEYS) fail(`${prefix}config has more than ${CONFIG_MAX_KEYS} keys`);
  const config: Record<string, string> = {};
  for (const [key, value] of entries) {
    if (!CONFIG_KEY.test(key)) fail(`${prefix}config key '${key}' must match [a-zA-Z][a-zA-Z0-9]*`);
    if (typeof value !== 'string') return fail(`${prefix}config.${key} must be text`);
    config[key] = value;
  }
  return config;
}

function parseEntry(raw: unknown, index: number): RegistryEntry {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return fail(`entry #${index + 1} must be an object`);
  const record = raw as Record<string, unknown>;
  const label = typeof record['id'] === 'string' && record['id'] !== '' ? record['id'] : `#${index + 1}`;
  const prefix = `entry '${label}': `;
  for (const field of Object.keys(record)) {
    if (!(ENTRY_FIELDS as readonly string[]).includes(field)) fail(`${prefix}unknown field '${field}'`);
  }
  const text = (field: 'id' | 'name' | 'path' | 'location'): string => {
    const value = record[field];
    return typeof value === 'string' && value.trim() !== '' ? value : fail(`${prefix}${field} is required`);
  };
  const [id, name, path, location] = [text('id'), text('name'), text('path'), text('location')];
  const description = record['description'];
  if (!ID.test(id)) fail(`${prefix}id must match [a-z0-9-]+`);
  if (!PATH.test(path)) fail(`${prefix}path '${path}' must look like /capstone/<segment>`);
  if (!isLocation(location)) fail(`${prefix}location must be a URL ending in '/'`);
  if (description !== undefined && typeof description !== 'string') fail(`${prefix}description must be text`);
  const config = record['config'] === undefined ? undefined : parseConfig(record['config'], prefix);
  return {
    id,
    name,
    path,
    location,
    ...(typeof description === 'string' && { description }),
    ...(config !== undefined && { config }),
  };
}

function overlaps(a: string, b: string): boolean {
  return a === b || a.startsWith(`${b}/`) || b.startsWith(`${a}/`);
}

/** Validates a registry document; throws an Error whose message names the entry and the problem. */
export function parseRegistry(raw: unknown): Registry {
  const parsed = documentSchema.safeParse(raw);
  if (!parsed.success) {
    return fail('expected { version: 1, entries: [...] }');
  }

  const entries = parsed.data.entries.map((element, index) => parseEntry(element, index));
  const seen = new Set<string>();
  
  for (const entry of entries) {
    if (seen.has(entry.id)) fail(`duplicate id '${entry.id}'`);
    seen.add(entry.id);
  }

  entries.forEach((entry, i) => {
    for (const other of entries.slice(i + 1)) {
      if (overlaps(entry.path, other.path)) {
        fail(`entries '${entry.id}' and '${other.id}' own overlapping paths`);
      }
    }
  });
  
  const auth = parsed.data.auth === undefined ? undefined : parseAuth(parsed.data.auth);
  return { version: 1, shared: parsed.data.shared ?? {}, entries, ...(auth !== undefined && { auth }) };
}
