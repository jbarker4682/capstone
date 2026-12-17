/** A URL with a host and one of `protocols` (each with its colon, e.g. `https:`); a parser for `Setting.parse`. */
export function urlWith(raw: string, protocols: readonly string[]): string | undefined {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return undefined;
  }
  return protocols.includes(url.protocol) && url.hostname !== '' ? raw : undefined;
}
