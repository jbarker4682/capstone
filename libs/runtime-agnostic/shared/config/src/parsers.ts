// Parsers for `Setting.parse`: each returns the value, or undefined when the raw text is invalid.

/** A whole number from `min` to `max`, written in digits only. */
export function integer(raw: string, min: number, max: number): number | undefined {
  if (!/^\d+$/.test(raw)) {return undefined;}
  const value = Number(raw);
  return value >= min && value <= max ? value : undefined;
}

/** A URL with a host and one of `protocols` (each with its colon, e.g. `https:`). */
export function urlWith(raw: string, protocols: readonly string[]): string | undefined {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return undefined;
  }
  return protocols.includes(url.protocol) && url.hostname !== '' ? raw : undefined;
}

/** Any text that is not empty or only spaces. */
export function nonEmpty(raw: string): string | undefined {
  return raw.trim() === '' ? undefined : raw;
}
