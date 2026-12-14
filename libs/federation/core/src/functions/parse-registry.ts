import { z } from 'zod';

import { CONFIG_KEY, CONFIG_MAX_KEYS, ENTRY_FIELDS, ID, PATH } from '../constants.ts';
import type { BaseConfig, JsonValue, Registry, RegistryAuth, RemoteRegistration } from '../types.ts';
import { isLocation } from './is-location.ts';

const jsonValueSchema: z.ZodType<JsonValue> = z.lazy(() =>
  z.union([
    z.boolean(),
    z.null(),
    z.number(),
    z.string(),
    z.array(jsonValueSchema),
    z.record(z.string(), jsonValueSchema),
  ]),
);

const documentSchema = z.strictObject({
  auth: z.unknown().optional(),
  entries: z.array(z.unknown()),
  shared: z.record(z.string(), z.string()).optional(),
  version: z.literal(1),
});

const authSchema = z.strictObject({
  kind: z.string().regex(ID),
  settings: jsonValueSchema.optional(),
});

function fail(message: string): never {
  throw new Error(`registry: ${message}`);
}

// Only the shape: the option that kind names checks its own settings (critique R5-C16)
function parseAuth(raw: unknown): RegistryAuth {
  const parsed = authSchema.safeParse(raw);

  if (!parsed.success) {
    return fail('auth must be { kind, settings }, kind matching [a-z0-9-]+');
  }

  const { kind, settings } = parsed.data;

  return settings === undefined
    ? { kind }
    : { kind, settings };
}

function parseConfig(raw: unknown, prefix: string): BaseConfig {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return fail(`${prefix}config must be an object`);
  }

  const entries = Object.entries(raw);

  if (entries.length > CONFIG_MAX_KEYS) {
    fail(`${prefix}config has more than ${CONFIG_MAX_KEYS} keys`);
  }

  const config: Record<string, string> = {};

  for (const [key, value] of entries) {
    if (!CONFIG_KEY.test(key)) {
      fail(`${prefix}config key '${key}' must match [a-zA-Z][a-zA-Z0-9]*`);
    }

    if (typeof value !== 'string') {
      fail(`${prefix}config.${key} must be text`);
    }

    config[key] = value;
  }

  return config;
}

function validateEntryValues({
  description,
  id,
  location,
  path,
  prefix,
}: {
  description: unknown;
  id: string;
  location: string;
  path: string;
  prefix: string;
}): void {
  if (!ID.test(id)) {
    fail(`${prefix}id must match [a-z0-9-]+`);
  }

  if (!PATH.test(path)) {
    fail(`${prefix}path '${path}' must look like /capstone/<segment>`);
  }

  if (!isLocation(location)) {
    fail(`${prefix}location must be a URL ending in '/'`);
  }

  if (description !== undefined && typeof description !== 'string') {
    fail(`${prefix}description must be text`);
  }
}

function parseEntry(raw: unknown, index: number): RemoteRegistration {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return fail(`entry #${index + 1} must be an object`);
  }

  const record = raw as Record<string, unknown>;
  const label = typeof record['id'] === 'string' && record['id'] !== ''
    ? record['id']
    : `#${index + 1}`;
  const prefix = `entry '${label}': `;

  for (const field of Object.keys(record)) {
    if (!(ENTRY_FIELDS as readonly string[]).includes(field)) {
      fail(`${prefix}unknown field '${field}'`);
    }
  }

  const text = (field: 'id' | 'name' | 'path' | 'location'): string => {
    const value = record[field];

    return typeof value === 'string' && value.trim() !== ''
      ? value
      : fail(`${prefix}${field} is required`);
  };

  const [id, name, path, location] = [
    text('id'),
    text('name'),
    text('path'),
    text('location'),
  ];

  const description = record['description'];

  validateEntryValues({
    description,
    id,
    location,
    path,
    prefix,
  });

  const config = record['config'] === undefined
    ? undefined
    : parseConfig(record['config'], prefix);

  return {
    id,
    location,
    name,
    path,
    ...(config !== undefined && { config }),
    ...(typeof description === 'string' && { description }),
  };
}

function overlaps(a: string, b: string): boolean {
  return a === b || a.startsWith(`${b}/`) || b.startsWith(`${a}/`);
}

/**
 * Validates a registry document; throws an Error whose message names the entry and the problem.
 */
export function parseRegistry(raw: unknown): Registry {
  const parsed = documentSchema.safeParse(raw);

  if (!parsed.success) {
    return fail('expected { version: 1, entries: [...] }');
  }

  const entries = parsed.data.entries.map((element, index) => parseEntry(element, index));
  const seen = new Set<string>();

  for (const entry of entries) {
    if (seen.has(entry.id)) {
      fail(`duplicate id '${entry.id}'`);
    }

    seen.add(entry.id);
  }

  entries.forEach((entry, index) => {
    for (const other of entries.slice(index + 1)) {
      if (overlaps(entry.path, other.path)) {
        fail(`entries '${entry.id}' and '${other.id}' own overlapping paths`);
      }
    }
  });

  const auth = parsed.data.auth === undefined
    ? undefined
    : parseAuth(parsed.data.auth);

  return {
    entries,
    shared: parsed.data.shared ?? {},
    version: 1,
    ...(auth !== undefined && { auth }),
  };
}
