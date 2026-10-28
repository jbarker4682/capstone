// One lowercase kebab-case path segment (spec 009 data model "Name segment").
const SEGMENT_PATTERN = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;

export function validateSegment(value: string, label: string): void {
  if (!SEGMENT_PATTERN.test(value)) {
    throw new Error(
      `Invalid ${label} "${value}": use lowercase letters, digits, and single hyphens, starting with a letter`,
    );
  }
}

// Scopes the boundary rules fix (spec 009 critique R11-C11): an app named after one would share that scope.
export const RESERVED_SCOPES: readonly string[] = ['shared', 'tooling'];

export function validateAppName(name: string): void {
  validateSegment(name, 'name');
  if (RESERVED_SCOPES.includes(name)) {
    throw new Error(`Invalid name "${name}": ${RESERVED_SCOPES.join(' and ')} are reserved scopes`);
  }
}

export function titleCase(name: string): string {
  return name
    .split('-')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

// Package and project names per kind (research R2).
export const webAppName = (name: string): string => `${name}-app`;
export const pageName = (name: string): string => `${name}-page`;
export const webE2eName = (name: string): string => `${name}-e2e`;
export const platformAppName = (name: string): string => `platform-${name}-app`;
export const platformE2eName = (name: string): string => `platform-${name}-e2e`;
export const libraryName = (family: string, group: string, name: string): string => `${family}-${group}-${name}`;
export const packageName = (name: string): string => `@jrb-capstone/${name}`;
export const toolName = (segments: string[]): string => `tools-${segments.join('-')}`;
