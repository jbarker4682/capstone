import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import type { SecretSource } from 'runtime-agnostic-shared-secret-contracts';
import { z } from 'zod';
import { requestContext } from './context.ts';
import { ROLE_KEY_RULE } from './schema/roles.ts';

// The signed internal context (spec 012 contracts/mcp-server.md "Transport & Security", FR-016): the MCP service
// trusts only a user id and role that platform-chat-app signed for this exact request, within a short window, once

export const CONTEXT_HEADER = 'x-capstone-context';
export const SIGNATURE_HEADER = 'x-capstone-sig';
/** How far a context's time may be from the verifier's clock, either way. */
export const CONTEXT_WINDOW_MS = 60_000;
export const MIN_SECRET_BYTES = 32;
/** The setting naming the current signing secret in the secret source (ADR 0089); the secret is never a setting. */
export const CONTEXT_SECRET_SETTING = 'INTERNAL_CONTEXT_CURRENT_SECRET';

const HEX_SHA256 = /^[0-9a-f]{64}$/;
// W3C trace context, version 00
const TRACEPARENT = /^00-[0-9a-f]{32}-[0-9a-f]{16}-[0-9a-f]{2}$/;

const contextPayload = z.strictObject({
  userId: requestContext.shape.userId,
  // iam cannot import the domains that declare role access, so it checks the shape and the consumer checks the key
  role: z.string().regex(new RegExp(ROLE_KEY_RULE)),
  traceparent: z.string().regex(TRACEPARENT),
  ts: z.int(),
  nonce: z.string().min(1).max(128),
  method: z.string().min(1),
  path: z.string().min(1),
  bodyHash: z.string().regex(HEX_SHA256),
});

/** The request a context is signed for: who, under which role, which trace, and the exact method, path and body bytes. */
export interface SignedRequest {
  readonly userId: string;
  /** The acting user's role key, resolved by the chat service, never from a tool argument or the client. */
  readonly role: string;
  readonly traceparent: string;
  readonly method: string;
  readonly path: string;
  readonly body: string | Uint8Array;
}

// A type alias, not an interface, so the headers pass as a plain header record (to verify, or to fetch) as they are
export type InternalContextHeaders = {
  readonly [CONTEXT_HEADER]: string;
  readonly [SIGNATURE_HEADER]: string;
};

export type InternalContextReason =
  | 'missing_header'
  | 'bad_signature'
  | 'malformed_context'
  | 'expired'
  | 'request_mismatch'
  | 'replayed'
  | 'replay_cache_full';

const REASON_STATUS: Readonly<Record<InternalContextReason, 401 | 403>> = {
  missing_header: 401,
  bad_signature: 401,
  malformed_context: 403,
  expired: 403,
  request_mismatch: 403,
  replayed: 403,
  replay_cache_full: 403,
};

/** A refused context: 401 when it is missing or unsigned, 403 when it is signed but not for this request now. Never echoes a header. */
export class InternalContextError extends Error {
  override readonly name = 'InternalContextError';
  readonly reason: InternalContextReason;
  readonly status: 401 | 403;

  constructor(reason: InternalContextReason) {
    super(`internal context refused: ${reason}`);
    this.reason = reason;
    this.status = REASON_STATUS[reason];
  }
}

const bodyHash = (body: string | Uint8Array) => createHash('sha256').update(body).digest('hex');
const signature = (secret: Uint8Array, context: string) => createHmac('sha256', secret).update(context).digest();

/** The two headers for `request`, signed with `secret`. */
export function signInternalContext(
  { userId, role, traceparent, method, path, body }: SignedRequest,
  { secret, now = Date.now(), nonce = randomUUID() }: { readonly secret: Uint8Array; readonly now?: number; readonly nonce?: string },
): InternalContextHeaders {
  const payload = { userId, role, traceparent, ts: now, nonce, method, path, bodyHash: bodyHash(body) };
  const context = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return { [CONTEXT_HEADER]: context, [SIGNATURE_HEADER]: signature(secret, context).toString('hex') };
}

export interface ReplayCache {
  /**
   * Records the nonce of a context signed at `ts` for as long as that context could be accepted, after dropping every
   * expired one; refuses one already recorded, or any when full.
   */
  remember(nonce: string, ts: number, now: number): 'fresh' | 'replayed' | 'full';
}

/**
 * The nonces seen within the window. A nonce is kept until its own `ts + windowMs`, not `now + windowMs`, so a
 * context signed slightly ahead of this clock can't be replayed after its nonce is dropped. When full of live nonces
 * it refuses new ones rather than evict one, since an evicted nonce could be replayed.
 */
export function createReplayCache({
  maxEntries = 10_000,
  windowMs = CONTEXT_WINDOW_MS,
}: { readonly maxEntries?: number; readonly windowMs?: number } = {}): ReplayCache {
  const expiries = new Map<string, number>();
  return {
    remember(nonce, ts, now) {
      for (const [seen, expiry] of expiries) {if (expiry < now) {expiries.delete(seen);}}
      if (expiries.has(nonce)) {return 'replayed';}
      if (expiries.size >= maxEntries) {return 'full';}
      expiries.set(nonce, ts + windowMs);
      return 'fresh';
    },
  };
}

type Headers = Readonly<Record<string, string | readonly string[] | undefined>>;

function header(headers: Headers, name: string): string {
  const value = headers[name];
  if (typeof value !== 'string' || value === '') {throw new InternalContextError('missing_header');}
  return value;
}

function decoded(context: string): z.infer<typeof contextPayload> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(context, 'base64url').toString('utf8'));
  } catch {
    throw new InternalContextError('malformed_context');
  }
  const result = contextPayload.safeParse(parsed);
  if (!result.success) {throw new InternalContextError('malformed_context');}
  return result.data;
}

/**
 * The user, role and trace a request's signed context names, or an `InternalContextError`. Checks, in order: both headers,
 * the signature in constant time against each of `secrets`, the payload, the time window, that it was signed for this
 * method, path and body, and last the nonce, so a refused request never uses one up. Two secrets (current, previous)
 * let the signing secret rotate with no refused request between the two services' updates (Phase 7 plan P5, Q10).
 */
export function verifyInternalContext(
  headers: Headers,
  request: Pick<SignedRequest, 'method' | 'path' | 'body'>,
  { secrets, replayCache, now = Date.now() }: { readonly secrets: readonly Uint8Array[]; readonly replayCache: ReplayCache; readonly now?: number },
): { userId: string; role: string; traceparent: string } {
  const context = header(headers, CONTEXT_HEADER);
  const given = header(headers, SIGNATURE_HEADER);
  if (!HEX_SHA256.test(given)) {throw new InternalContextError('bad_signature');}
  const actual = Buffer.from(given, 'hex');
  // Every key is compared, so the time taken does not say which one matched
  const matches = secrets.map((secret) => {
    const expected = signature(secret, context);
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  });
  if (!matches.includes(true)) {throw new InternalContextError('bad_signature');}
  const payload = decoded(context);
  if (Math.abs(now - payload.ts) > CONTEXT_WINDOW_MS) {throw new InternalContextError('expired');}
  if (payload.method !== request.method || payload.path !== request.path || payload.bodyHash !== bodyHash(request.body)) {
    throw new InternalContextError('request_mismatch');
  }
  const seen = replayCache.remember(payload.nonce, payload.ts, now);
  if (seen === 'replayed') {throw new InternalContextError('replayed');}
  if (seen === 'full') {throw new InternalContextError('replay_cache_full');}
  return { userId: payload.userId, role: payload.role, traceparent: payload.traceparent };
}

/**
 * The signing secret `name` from the secret source, as its UTF-8 bytes; refuses one shorter than `MIN_SECRET_BYTES`,
 * naming the secret and never its value.
 */
export async function readContextSecret(secrets: SecretSource, name: string): Promise<Buffer> {
  const secret = Buffer.from(await secrets.get(name), 'utf8');
  if (secret.length < MIN_SECRET_BYTES) {throw new Error(`secret ${name} must hold at least ${MIN_SECRET_BYTES} bytes`);}
  return secret;
}
