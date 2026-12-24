import { z } from 'zod';
import type { Refusal } from '../auth-strategy.ts';

/** Cognito's token endpoint, under the Managed Login domain. */
const TOKEN_ENDPOINT_PATH = '/oauth2/token';

/** How long the token endpoint may take before it counts as out of reach. */
const TOKEN_TIMEOUT_MS = 5000;

export interface ExchangeSettings {
  readonly domain: string;
  readonly clientId: string;
  readonly redirectUri: string;
}

/** The PKCE callback's code and the verifier its challenge was made from. */
export interface CodeGrant {
  readonly code: string;
  readonly codeVerifier: string;
}

export type Exchange =
  | { readonly ok: true; readonly accessToken: string; readonly expiresIn: number }
  | { readonly ok: false; readonly refusal: Refusal };

// Only the access token and its lifetime are read; the ID and refresh tokens are dropped, never kept or logged. A
// lifetime is at most a day, Cognito's longest access token
const tokenReply = z.object({ access_token: z.string().min(1), expires_in: z.number().int().min(1).max(86_400) });

const unavailable: Exchange = { ok: false, refusal: { error: 'unavailable', reason: 'token_endpoint' } };

/**
 * Trades a sign-in code at the token endpoint (https://docs.aws.amazon.com/cognito/latest/developerguide/token-endpoint.html):
 * a public client sends its `client_id`, the same `redirect_uri` the code was issued for, and the PKCE `code_verifier`.
 * A `400` (`invalid_grant` and the like) refuses the code; any other failure means the endpoint is out of reach.
 */
export async function exchangeCode(
  { domain, clientId, redirectUri }: ExchangeSettings,
  { code, codeVerifier }: CodeGrant,
  { timeoutMs = TOKEN_TIMEOUT_MS }: { readonly timeoutMs?: number } = {},
): Promise<Exchange> {
  const form = new URLSearchParams({ grant_type: 'authorization_code', client_id: clientId, code, code_verifier: codeVerifier, redirect_uri: redirectUri });
  try {
    const response = await fetch(new URL(TOKEN_ENDPOINT_PATH, domain), {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: form,
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (response.status === 400) {
      await response.body?.cancel();
      return { ok: false, refusal: { error: 'unauthorized', reason: 'code_refused' } };
    }
    if (response.status !== 200) {
      await response.body?.cancel();
      return unavailable;
    }
    const reply = tokenReply.safeParse(await response.json());
    if (!reply.success) {return unavailable;}
    return { ok: true, accessToken: reply.data.access_token, expiresIn: reply.data.expires_in };
  } catch {
    // A network error, the timeout, or a body that is not JSON
    return unavailable;
  }
}
