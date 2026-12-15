import { toCssPropertyName } from './to-css-property-name.ts';

export function serializeDeclarations(declarations: Readonly<Record<string, unknown>>): string {
  const parts: string[] = [];

  for (const [property, value] of Object.entries(declarations)) {
    if (typeof value === 'string' || typeof value === 'number') {
      parts.push(`${toCssPropertyName(property)}: ${String(value)};`);
    }
  }

  return parts.join(' ');
}
