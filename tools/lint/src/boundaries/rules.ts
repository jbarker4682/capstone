import { FAMILY_LAYERS } from './family-layers.ts';

// The boundary rules as data (spec 009 contracts/boundary-rules.md): each row is a tag and the tags a project
// carrying it may depend on. An import is allowed only when every dimension allows it.
export type Rows = Readonly<Record<string, readonly string[]>>;

const type = (name: string): string => `type:${name}`;

/** Every library layer, from the family table, as `type:*` tags. */
export const LAYER_TYPES: readonly string[] = [...new Set(Object.values(FAMILY_LAYERS).flat())].map(type);

// Every library layer may also use packages
const layer = (...names: string[]): string[] => [...names.map(type), 'type:package'];

export const TYPE_ROWS: Rows = {
  'type:app': ['type:page', ...LAYER_TYPES, 'type:package'],
  'type:e2e': ['type:app', 'type:page', ...LAYER_TYPES, 'type:package'],
  'type:package': ['type:package'],
  // Tools read shared contracts, utils, and packages (runtime keeps out browser-only ones), never other layers
  'type:tool': ['type:tool', 'type:contracts', 'type:util', 'type:package'],
  // Only apps and their e2e projects list type:page; a page shares its app's scope, so only its own app imports it
  'type:page': layer('feature', 'ui', 'data-access', 'util', 'contracts'),
  // Features never import each other: they combine as folders inside a page (ADR 0026)
  'type:feature': layer('ui', 'data-access', 'util', 'contracts'),
  'type:ui': layer('ui', 'util', 'contracts'),
  'type:data-access': layer('data-access', 'util', 'contracts'),
  'type:api': layer('application', 'domain', 'util', 'contracts'),
  'type:adapters': layer('adapters', 'application', 'domain', 'util', 'contracts'),
  'type:application': layer('domain', 'util', 'contracts'),
  'type:domain': layer('domain', 'util', 'contracts'),
  'type:util': layer('util'),
  'type:contracts': layer('contracts', 'util'),
};

export const RUNTIME_ROWS: Rows = {
  'runtime:browser': ['runtime:browser', 'runtime:agnostic'],
  'runtime:node': ['runtime:node', 'runtime:agnostic'],
  'runtime:agnostic': ['runtime:agnostic'],
};

// e2e projects run in Node but drive the browser apps they test, so they are not runtime-constrained
export const RUNTIME_CONSTRAINED_TYPES: readonly string[] = ['type:app', 'type:page', 'type:package', 'type:tool', ...LAYER_TYPES];

export const SHARED_SCOPE = 'scope:shared';
export const TOOLING_SCOPE = 'scope:tooling';

/** Scopes are open-ended: every `scope:*` tag gets this row, except the two fixed ones. */
export function scopeRow(scope: string): readonly string[] {
  if (scope === SHARED_SCOPE) return [SHARED_SCOPE];
  if (scope === TOOLING_SCOPE) return [TOOLING_SCOPE, SHARED_SCOPE];
  return [scope, SHARED_SCOPE];
}

// Configs and tests call tool interfaces. Nx needs a dependency to carry an allowed tag in every matching
// constraint, so type:tool joins every dimension's list, not only the type list.
export const TOOL_TYPE = 'type:tool';

export function withTools(row: readonly string[]): readonly string[] {
  return row.includes(TOOL_TYPE) ? row : [...row, TOOL_TYPE];
}
