import type { BaseConfig } from 'federation-core';

/**
 * Extracts and validates the chat API address from a remote registration's `config` (spec 012
 * contracts/federation-config.md): accepts a same-origin path or an `http(s)` URL, refusing
 * protocol-relative `//` paths and any other scheme.
 */
export function apiUrlOf(config: BaseConfig): string | undefined {
  const value = config['apiUrl'];

  if (value === undefined) {
    return undefined;
  } else if (value.startsWith('/')) {
    return value.startsWith('//')
      ? undefined
      : value;
  }

  try {
    const url = new URL(value);

    return url.protocol === 'http:' || url.protocol === 'https:'
      ? value
      : undefined;
  } catch {
    return undefined;
  }
}
