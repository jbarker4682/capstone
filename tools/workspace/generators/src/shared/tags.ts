import { FAMILY_LAYERS, type Family } from 'tools-lint/boundaries';

export type Runtime = 'browser' | 'node' | 'agnostic';

const FAMILY_RUNTIME: Record<Family, Runtime> = { web: 'browser', platform: 'node', 'runtime-agnostic': 'agnostic' };

function isFamily(value: string): value is Family {
  return Object.hasOwn(FAMILY_LAYERS, value);
}

// Throws listing the allowed values when the family or its layer is unknown (FR-014, FR-022a).
export function assertLayer(family: string, layer: string): asserts family is Family {
  if (!isFamily(family)) {
    throw new Error(`Invalid family "${family}": use one of ${Object.keys(FAMILY_LAYERS).join(', ')}`);
  }
  const layers: readonly string[] = FAMILY_LAYERS[family];
  if (!layers.includes(layer)) {
    throw new Error(`Invalid layer "${layer}" for family ${family}: use one of ${layers.join(', ')}`);
  }
}

// Tag sets per kind (research R2).
export const webAppTags = (name: string): string[] => [`scope:${name}`, 'type:app', 'runtime:browser'];
export const pageTags = (name: string): string[] => [`scope:${name}`, 'type:page', 'runtime:browser'];
export const e2eTags = (name: string): string[] => [`scope:${name}`, 'type:e2e', 'runtime:node'];
export const platformAppTags = (name: string): string[] => [`scope:${name}`, 'type:app', 'runtime:node'];
export const packageTags = (runtime: Runtime): string[] => ['scope:shared', 'type:package', `runtime:${runtime}`];
export const toolTags = (): string[] => ['scope:tooling', 'type:tool', 'runtime:node'];

export function libraryTags(family: string, group: string, layer: string): string[] {
  assertLayer(family, layer);
  return [`scope:${group}`, `type:${layer}`, `runtime:${FAMILY_RUNTIME[family]}`];
}
