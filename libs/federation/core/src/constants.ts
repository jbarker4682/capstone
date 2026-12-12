/**
 * Allowed top-level property keys inside a `RegistryEntry` object.
 */
export const ENTRY_FIELDS = [
  'config',
  'description',
  'id',
  'location',
  'name',
  'path',
] as const;

/**
 * Pattern for valid registry entry identifiers and auth option kinds.
 */
export const ID = /^[a-z0-9-]+$/;

/**
 * Pattern for valid micro-frontend route prefixes under `/capstone`.
 */
export const PATH = /^\/capstone(\/[a-z0-9-]+)+$/;

/**
 * Pattern for valid entry `config` keys (alphanumeric identifiers starting with a letter).
 */
export const CONFIG_KEY = /^[a-zA-Z][a-zA-Z0-9]*$/;

/**
 * Maximum number of keys allowed inside a single registry entry's `config` map.
 */
export const CONFIG_MAX_KEYS = 20;

/**
 * Query-string parameter name for repeatable developer micro-frontend location overrides.
 */
export const OVERRIDE_PARAM = 'mfe-override';

/**
 * `sessionStorage` key where parsed developer overrides persist across reloads.
 */
export const OVERRIDE_STORAGE_KEY = 'mfe-overrides';

/**
 * Root URL prefix owned by the Capstone host workspace.
 */
export const SITE_ROOT = '/capstone';
