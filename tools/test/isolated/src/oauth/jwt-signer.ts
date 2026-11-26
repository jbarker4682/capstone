import { generateKeyPairSync, randomUUID, sign, type webcrypto } from 'node:crypto';

/** A JSON value, as a JWT's header and claims hold them. */
export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

/** A JWT's claims (its payload). */
export type JwtClaims = { [claim: string]: JsonValue };

interface JwtHeader {
  alg: string;
  kid: string;
  typ: string;
}

/** The signer's public key as a JWKS lists it: `kid`, `alg` and `use` are what a verifier picks the key by. */
export interface SigningJwk extends webcrypto.JsonWebKey {
  kid: string;
  alg: string;
  use: string;
}

interface Jwks {
  keys: SigningJwk[];
}

export interface JwtSigner {
  /** The key set an issuer would publish at its JWKS URL: this signer's one public key. */
  jwks: Jwks;
  /**
   * A compact JWT of `claims`, always signed RS256 with this signer's private key. `header` replaces header fields,
   * e.g. a `kid` the key set does not list, so a test can build a token its verifier must refuse.
   */
  sign: (claims: JwtClaims, header?: Partial<JwtHeader>) => string;
}

const ALGORITHM = 'RS256';

function base64url(value: JsonValue | JwtHeader): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

/** A fresh RSA 2048 key pair with a random `kid`, standing in for an issuer's signing key in tests. */
export function createJwtSigner(): JwtSigner {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { format: 'jwk' },
  });
  const kid = randomUUID();
  return {
    jwks: { keys: [{ ...publicKey, kid, alg: ALGORITHM, use: 'sig' }] },
    sign: (claims, header = {}) => {
      const signingInput = `${base64url({ alg: ALGORITHM, kid, typ: 'JWT', ...header })}.${base64url(claims)}`;
      // RS256 is RSASSA-PKCS1-v1_5 with SHA-256, Node's default padding for an RSA key
      const signature = sign('sha256', Buffer.from(signingInput), privateKey).toString('base64url');
      return `${signingInput}.${signature}`;
    },
  };
}
