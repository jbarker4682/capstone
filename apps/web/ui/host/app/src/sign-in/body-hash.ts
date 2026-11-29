/**
 * Lower-case hex SHA-256 of a body, for `x-amz-content-sha256`, which CloudFront OAC needs on a POST to a Lambda URL
 * (ADR 0062). Core plumbing: every sign-in option that posts to the chat service sends it, so none reaches into another.
 */
export async function sha256Hex(text: string, crypto: Pick<Crypto, 'subtle'>): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
}
