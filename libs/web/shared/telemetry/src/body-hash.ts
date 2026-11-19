import { hexOf } from './hex-of.ts';

/**
 * The hex SHA-256 of the exact body text, for the `x-amz-content-sha256` header: CloudFront's origin access control
 * signs a POST to a Lambda Function URL only when the client sends its body hash (spec 013 contracts/aws-infra-and-cli.md).
 */
export async function bodyHash(text: string): Promise<string> {
  return hexOf(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))));
}
