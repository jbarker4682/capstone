/**
 * Converts a camelCase CSS property name to kebab-case while preserving `--*` custom properties verbatim.
 * @example toCssPropertyName('minHeight') // 'min-height'
 */
export function toCssPropertyName(property: string): string {
  if (property.startsWith('--')) {
    return property;
  }

  return property.replaceAll(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}
