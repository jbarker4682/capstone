import { isLocation, type Registry } from './registry.ts';

export const OVERRIDE_PARAM = 'mfe-override';
export const OVERRIDE_STORAGE_KEY = 'mfe-overrides';

export type Overrides = Record<string, string>;

export interface ParsedOverrides {
  overrides: Overrides;
  /** Raw values that were ignored because they are not `<id>=<location ending in />`. */
  rejected: string[];
}

function parseStored(stored: string | null): Overrides {
  if (!stored) return {};
  try {
    const value: unknown = JSON.parse(stored);
    if (typeof value !== 'object' || value === null) return {};
    return Object.fromEntries(
      Object.entries(value).filter((pair): pair is [string, string] => typeof pair[1] === 'string' && isLocation(pair[1])),
    );
  } catch {
    return {};
  }
}

/** Developer overrides from `?mfe-override=<id>=<location>` (repeatable) on top of stored ones. */
export function parseOverrides(search: string, stored: string | null): ParsedOverrides {
  const overrides = parseStored(stored);
  const rejected: string[] = [];
  for (const raw of new URLSearchParams(search).getAll(OVERRIDE_PARAM)) {
    const separator = raw.indexOf('=');
    const id = raw.slice(0, separator);
    const location = raw.slice(separator + 1);
    if (separator > 0 && isLocation(location)) overrides[id] = location;
    else rejected.push(raw);
  }
  return { overrides, rejected };
}

export interface AppliedOverrides {
  registry: Registry;
  /** Entry ids whose location was replaced. */
  applied: string[];
}

export function applyOverrides(registry: Registry, overrides: Overrides): AppliedOverrides {
  const applied: string[] = [];
  const entries = registry.entries.map((entry) => {
    const location = overrides[entry.id];
    if (location === undefined) return entry;
    applied.push(entry.id);
    return { ...entry, location };
  });
  return { registry: { ...registry, entries }, applied };
}
