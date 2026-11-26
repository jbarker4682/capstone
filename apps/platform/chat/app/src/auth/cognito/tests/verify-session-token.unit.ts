import { randomBytes, randomUUID } from 'node:crypto';
import { CognitoJwtVerifier } from 'aws-jwt-verify';
import { FetchError } from 'aws-jwt-verify/error';
import type { Fetcher } from 'aws-jwt-verify/https';
import { createJwtSigner, type JwtClaims } from 'tools-test-isolated/oauth';
import { createSessionVerifier, type SessionVerifier } from '../verify-session-token.ts';

const POOL = 'us-east-1_TestPool1';
const CLIENT_ID = 'test-client-id';
// The issuer the verifier expects, from the option's own input, never typed out
const { issuer: ISSUER } = CognitoJwtVerifier.parseUserPoolId(POOL);
const signer = createJwtSigner();

const bytesOf = (value: object): ArrayBuffer => new TextEncoder().encode(JSON.stringify(value)).buffer;
const keysFrom = (value: object): Fetcher => ({ fetch: () => Promise.resolve(bytesOf(value)) });

const now = (): number => Math.floor(Date.now() / 1000);

// A Managed Login access token's claims (spec 014 T008a step 9), for a generated login
function claims(login: string, changes: JwtClaims = {}): JwtClaims {
  return {
    sub: randomUUID(),
    iss: ISSUER,
    client_id: CLIENT_ID,
    token_use: 'access',
    scope: 'openid',
    username: login,
    auth_time: now(),
    iat: now(),
    exp: now() + 600,
    jti: randomUUID(),
    origin_jti: randomUUID(),
    version: 2,
    ...changes,
  };
}

let login: string;
let verify: SessionVerifier;

beforeEach(() => {
  login = `p.${randomBytes(4).toString('hex')}`;
  // A fresh key cache each test, so no test sees another's cached keys or penalty box
  verify = createSessionVerifier({ userPoolId: POOL, clientId: CLIENT_ID, fetcher: keysFrom(signer.jwks) });
});

describe('createSessionVerifier', () => {
  it("gives a valid token's username", async () => {
    await expect(verify(signer.sign(claims(login)))).resolves.toEqual({ ok: true, login });
  });

  it.each<[string, (login: string) => string, string]>([
    ['an expired token', (name) => signer.sign(claims(name, { exp: now() - 600, iat: now() - 1200 })), 'expired'],
    ['an ID token', (name) => signer.sign(claims(name, { token_use: 'id', aud: CLIENT_ID })), 'token_use'],
    ["another app client's token", (name) => signer.sign(claims(name, { client_id: 'other-client-id' })), 'client_id'],
    // An SDK password sign-in's token has no scope claim at all (spec 014 T008a step 10)
    ['a token without a scope claim', (name) => signer.sign(Object.fromEntries(Object.entries(claims(name)).filter(([claim]) => claim !== 'scope'))), 'scope'],
    ['a token whose scope lacks openid', (name) => signer.sign(claims(name, { scope: 'aws.cognito.signin.user.admin' })), 'scope'],
    ["a token signed by another key under this key's kid", (name) => createJwtSigner().sign(claims(name), { kid: signer.jwks.keys[0]?.kid ?? '' }), 'invalid_token'],
    ['a token naming a key the pool does not list', (name) => signer.sign(claims(name), { kid: randomUUID() }), 'invalid_token'],
    ['a token that is not a JWT', () => 'not-a-token', 'invalid_token'],
  ])('refuses %s as unauthorized (%s)', async (_case, token, reason) => {
    await expect(verify(token(login))).resolves.toEqual({ ok: false, refusal: { error: 'unauthorized', reason } });
  });

  // The library decides whether another pool's issuer is a refused issuer claim or an issuer it was not set up for;
  // either is a refused token
  it("refuses another pool's token as unauthorized", async () => {
    const other = CognitoJwtVerifier.parseUserPoolId('us-east-1_OtherPool2').issuer;

    await expect(verify(signer.sign(claims(login, { iss: other })))).resolves.toEqual({ ok: false, refusal: expect.objectContaining({ error: 'unauthorized' }) });
  });

  it.each<[string, Fetcher]>([
    ['the key fetch fails', { fetch: () => Promise.reject(new FetchError('https://keys.example.test', 'unreachable')) }],
    ['the reply is no key set', keysFrom({ notKeys: true })],
  ])('answers unavailable, never a sign-out, when %s', async (_case, fetcher) => {
    const unreachable = createSessionVerifier({ userPoolId: POOL, clientId: CLIENT_ID, fetcher });

    await expect(unreachable(signer.sign(claims(login)))).resolves.toEqual({ ok: false, refusal: { error: 'unavailable', reason: 'keys_unreachable' } });
  });

  it("throws an error that is not the library's, so the server answers 500", async () => {
    const broken = createSessionVerifier({ userPoolId: POOL, clientId: CLIENT_ID, fetcher: { fetch: () => Promise.reject(new TypeError('bug')) } });

    await expect(broken(signer.sign(claims(login)))).rejects.toThrow(TypeError);
  });
});
