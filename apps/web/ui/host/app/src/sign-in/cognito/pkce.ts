type PageCrypto = Pick<Crypto, 'getRandomValues' | 'subtle'>;

function base64url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

async function sha256(text: string, crypto: PageCrypto): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
}

/** 32 random bytes as base64url (43 characters): a PKCE code verifier, or a `state` value (RFC 7636 section 4.1). */
export function randomText(crypto: PageCrypto): string {
  return base64url(crypto.getRandomValues(new Uint8Array(32)));
}

/** The `S256` code challenge: base64url of the verifier's SHA-256 (RFC 7636 section 4.2). */
export async function challengeOf(verifier: string, crypto: PageCrypto): Promise<string> {
  return base64url(await sha256(verifier, crypto));
}

/** Lower-case hex SHA-256 of a body, for `x-amz-content-sha256`, which CloudFront OAC needs on a POST to a Lambda URL. */
export async function sha256Hex(text: string, crypto: PageCrypto): Promise<string> {
  return Array.from(await sha256(text, crypto), (byte) => byte.toString(16).padStart(2, '0')).join('');
}
