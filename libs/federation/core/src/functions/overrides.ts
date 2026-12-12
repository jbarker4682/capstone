import { OVERRIDE_PARAM } from '../constants.ts';
import type { AppliedOverrides, Overrides, ParsedOverrides, Registry } from '../types.ts';
import { isLocation } from './is-location.ts';

function parseStored(stored: string | null): Overrides {
  if (!stored) {
    return {};
  }

  try {
    const value: unknown = JSON.parse(stored);

    if (typeof value !== 'object' || value === null) {
      return {};
    }

    return Object.fromEntries(
      Object.entries(value).filter(
        (pair): pair is [string, string] => typeof pair[1] === 'string' && isLocation(pair[1]),
      ),
    );
  } catch {
    return {};
  }
}

/**
 * Parses developer overrides from repeatable `?mfe-override=<id>=<location>` query parameters
 * layered on top of stored overrides.
 */
export function parseOverrides(search: string, stored: string | null): ParsedOverrides {
  const overrides = parseStored(stored);
  const rejected: string[] = [];

  for (const raw of new URLSearchParams(search).getAll(OVERRIDE_PARAM)) {
    const separator = raw.indexOf('=');
    const id = raw.slice(0, separator);
    const location = raw.slice(separator + 1);

    if (separator > 0 && isLocation(location)) {
      overrides[id] = location;
    } else {
      rejected.push(raw);
    }
  }

  return {
    overrides,
    rejected,
  };
}

/**
 * Applies validated developer overrides onto matching registry entries and reports the overridden
 * entry ids.
 */
export function applyOverrides(registry: Registry, overrides: Overrides): AppliedOverrides {
  const applied: string[] = [];

  const entries = registry.entries.map((entry) => {
    const location = overrides[entry.id];

    if (location === undefined) {
      return entry;
    }

    applied.push(entry.id);

    return {
      ...entry,
      location,
    };
  });

  return {
    applied,
    registry: {
      ...registry,
      entries,
    },
  };
}
