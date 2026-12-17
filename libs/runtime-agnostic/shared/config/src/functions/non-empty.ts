/** Any text that is not empty or only spaces; a parser for `Setting.parse`. */
export function nonEmpty(raw: string): string | undefined {
  return raw.trim() === '' ? undefined : raw;
}
