import { CognitoJwtVerifier } from 'aws-jwt-verify';
import {
  CognitoJwtInvalidClientIdError,
  CognitoJwtInvalidTokenUseError,
  FetchError,
  JwksValidationError,
  JwtBaseError,
  JwtExpiredError,
  JwtInvalidIssuerError,
  JwtInvalidScopeError,
  WaitPeriodNotYetEndedJwkError,
} from 'aws-jwt-verify/error';
import { SimpleFetcher, type Fetcher } from 'aws-jwt-verify/https';
import { SimpleJwksCache } from 'aws-jwt-verify/jwk';
import type { Refusal } from '../auth-strategy.ts';

/** How long a fetch of the pool's keys may take before it counts as out of reach. */
const KEYS_TIMEOUT_MS = 5000;

export interface SessionVerifierOptions {
  readonly userPoolId: string;
  readonly clientId: string;
  /** Where the keys come from; the library's HTTPS fetcher when unset. Tests hand in a test key set. */
  readonly fetcher?: Fetcher;
}

export type TokenCheck = { readonly ok: true; readonly login: string } | { readonly ok: false; readonly refusal: Refusal };

export type SessionVerifier = (token: string) => Promise<TokenCheck>;

type ErrorClass = abstract new (...args: never[]) => Error;

const keysUnreachable: Refusal = { error: 'unavailable', reason: 'keys_unreachable' };

// The library's error classes (aws-jwt-verify error.d.ts), most specific first, each with its refusal. The keys out of
// reach is `unavailable`, never a sign-out: a failed fetch (FetchError and its NonRetryableFetchError), a reply that is
// no key set, and the penalty box's wait after a token named an unknown key, so a real key rotation inside those 10
// seconds is retried. Every other library error is a refused token. The messages quote claim values, so only the
// reason is kept
const REFUSALS: readonly [ErrorClass, Refusal][] = [
  [FetchError, keysUnreachable],
  [JwksValidationError, keysUnreachable],
  [WaitPeriodNotYetEndedJwkError, keysUnreachable],
  [JwtExpiredError, { error: 'unauthorized', reason: 'expired' }],
  [JwtInvalidScopeError, { error: 'unauthorized', reason: 'scope' }],
  [CognitoJwtInvalidTokenUseError, { error: 'unauthorized', reason: 'token_use' }],
  [CognitoJwtInvalidClientIdError, { error: 'unauthorized', reason: 'client_id' }],
  [JwtInvalidIssuerError, { error: 'unauthorized', reason: 'issuer' }],
  [JwtBaseError, { error: 'unauthorized', reason: 'invalid_token' }],
];

/**
 * Checks a session's access token: the pool's signature and issuer, not expired, `token_use` access, this app
 * client's `client_id`, and `openid` in `scope`, which only Managed Login's authorization-code tokens carry (an SDK
 * password sign-in's token has no `scope`, spec 014 T008a step 10). Gives the token's `username`, the persona's login,
 * or a refusal; any error that is not the library's is thrown.
 */
export function createSessionVerifier({ userPoolId, clientId, fetcher }: SessionVerifierOptions): SessionVerifier {
  const jwksCache = new SimpleJwksCache({ fetcher: fetcher ?? new SimpleFetcher({ defaultRequestOptions: { responseTimeout: KEYS_TIMEOUT_MS } }) });
  const verifier = CognitoJwtVerifier.create({ userPoolId, tokenUse: 'access', clientId, scope: 'openid' }, { jwksCache });
  return async (token) => {
    try {
      const payload = await verifier.verify(token);
      return { ok: true, login: payload.username };
    } catch (error) {
      const refusal = REFUSALS.find(([type]) => error instanceof type)?.[1];
      if (refusal === undefined) {throw error;}
      return { ok: false, refusal };
    }
  };
}
