/**
 * Parses an absolute `http:` or `https:` URL, returning `undefined` for any other protocol or
 * malformed string.
 */
function httpUrl(value: string): URL | undefined {
  try {
    const url = new URL(value);

    return url.protocol === 'https:' || url.protocol === 'http:'
      ? url
      : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Reports whether `value` is a valid remote micro-frontend base location (same-origin path or
 * `http(s)` URL ending in `/`, refusing protocol-relative `//` paths).
 */
export function isLocation(value: string): boolean {
  if (!value.endsWith('/')) {
    return false;
  } else if (value.startsWith('/')) {
    return !value.startsWith('//');
  }

  return httpUrl(value) !== undefined;
}
