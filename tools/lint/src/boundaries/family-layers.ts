// The one source of library layers per family (spec 009 FR-022a): the boundary rules and the generators both read
// it. No imports, so the generators can load it without loading ESLint.
export const FAMILY_LAYERS = {
  web: ['feature', 'ui', 'data-access', 'util'],
  platform: ['domain', 'application', 'adapters', 'api', 'util'],
  'runtime-agnostic': ['contracts', 'util'],
} as const;

export type Family = keyof typeof FAMILY_LAYERS;
export type Layer = (typeof FAMILY_LAYERS)[Family][number];
