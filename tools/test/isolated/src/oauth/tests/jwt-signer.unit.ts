import { createPublicKey, randomUUID, verify } from 'node:crypto';
import { createJwtSigner, type SigningJwk } from '../jwt-signer.ts';

function partsOf(token: string): { header: string; payload: string; signature: string } {
  const [header = '', payload = '', signature = '', ...rest] = token.split('.');
  expect(rest).toEqual([]);
  return { header, payload, signature };
}

function decoded(part: string): unknown {
  return JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
}

function verifies(token: string, jwk: SigningJwk): boolean {
  const { header, payload, signature } = partsOf(token);
  return verify(
    'sha256',
    Buffer.from(`${header}.${payload}`),
    createPublicKey({ key: jwk, format: 'jwk' }),
    Buffer.from(signature, 'base64url'),
  );
}

function onlyKey(jwks: { keys: SigningJwk[] }): SigningJwk {
  expect(jwks.keys).toHaveLength(1);
  const [key] = jwks.keys;
  if (!key) {throw new Error('the key set has no key');}
  return key;
}

const claims = { sub: randomUUID(), scope: 'openid', exp: 1, nested: { list: [true, null] } };

describe('createJwtSigner', () => {
  it('publishes one public RS256 signing key with a kid, and no private part', () => {
    const key = onlyKey(createJwtSigner().jwks);
    expect(key).toMatchObject({ kty: 'RSA', alg: 'RS256', use: 'sig' });
    expect(key.kid).not.toBe('');
    expect(key.d).toBeUndefined();
    expect(createPublicKey({ key, format: 'jwk' }).type).toBe('public');
  });

  it('gives each signer its own kid', () => {
    expect(onlyKey(createJwtSigner().jwks).kid).not.toBe(onlyKey(createJwtSigner().jwks).kid);
  });

  it('signs a compact JWT whose header names the published key and whose payload is the claims', () => {
    const signer = createJwtSigner();
    const key = onlyKey(signer.jwks);
    const token = signer.sign(claims);
    const { header, payload } = partsOf(token);
    expect(decoded(header)).toEqual({ alg: key.alg, kid: key.kid, typ: 'JWT' });
    expect(decoded(payload)).toEqual(claims);
    expect(verifies(token, key)).toBe(true);
  });

  it('does not verify against another signer key', () => {
    expect(verifies(createJwtSigner().sign(claims), onlyKey(createJwtSigner().jwks))).toBe(false);
  });

  it('puts a header override in the header and still signs with its own key', () => {
    const signer = createJwtSigner();
    const kid = randomUUID();
    const token = signer.sign(claims, { kid });
    expect(decoded(partsOf(token).header)).toMatchObject({ kid });
    expect(verifies(token, onlyKey(signer.jwks))).toBe(true);
  });
});
