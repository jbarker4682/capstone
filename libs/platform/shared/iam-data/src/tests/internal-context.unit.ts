import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import { createMemorySecretSource } from 'platform-shared-secrets';
import { generatedNames } from '../../tests/functional/support/generated-domain.ts';
import {
  CONTEXT_HEADER,
  CONTEXT_WINDOW_MS,
  createReplayCache,
  InternalContextError,
  LOCAL_USER_ID,
  MIN_SECRET_BYTES,
  readContextSecret,
  SIGNATURE_HEADER,
  signInternalContext,
  verifyInternalContext,
  type InternalContextHeaders,
  type InternalContextReason,
  type SignedRequest,
} from '../index.ts';

const secret = randomBytes(MIN_SECRET_BYTES);
const now = Date.parse('2026-11-14T12:00:00Z');
// The signature covers any request, so its role, path and body are generated words, never one real call; the signer
// checks a role's shape only, so no role row is needed
const { random, word } = generatedNames(1);
const request: SignedRequest = {
  userId: LOCAL_USER_ID,
  role: word(),
  traceparent: `00-${'a'.repeat(32)}-${'b'.repeat(16)}-01`,
  method: 'POST',
  path: `/${word()}`,
  body: JSON.stringify({ [word()]: word(), [word()]: random.int(1, 99) }),
};
// A value no context field takes, so a refusal that repeats it is caught
const malformed = `${word()} ${word()}`;

const sign = (overrides: Partial<SignedRequest> = {}, at = now) => signInternalContext({ ...request, ...overrides }, { secret, now: at });

function verify(headers: Record<string, string | undefined>, options: { at?: number; cache?: ReturnType<typeof createReplayCache> } = {}) {
  return verifyInternalContext(headers, request, { secrets: [secret], replayCache: options.cache ?? createReplayCache(), now: options.at ?? now });
}

function refusal(run: () => unknown): InternalContextError {
  try {
    run();
  } catch (error) {
    if (error instanceof InternalContextError) {return error;}
    throw error;
  }
  throw new Error('the context was accepted');
}

const expectRefused = (run: () => unknown, reason: InternalContextReason, status: 401 | 403) =>
  expect(refusal(run)).toMatchObject({ reason, status });

describe('signed internal context (spec 012 contracts/mcp-server.md)', () => {
  it('verifies what it signed, giving back the user, the role and the trace', () => {
    expect(verify({ ...sign() })).toEqual({ userId: request.userId, role: request.role, traceparent: request.traceparent });
  });

  it.each([CONTEXT_HEADER, SIGNATURE_HEADER])('refuses a request without %s with 401', (name) => {
    expectRefused(() => verify({ ...sign(), [name]: undefined }), 'missing_header', 401);
  });

  it('refuses a signature that is not 64 hex characters, is wrong, or came from another secret, with 401', () => {
    const headers: InternalContextHeaders = sign();
    const signature = headers[SIGNATURE_HEADER];
    const flipped = `${signature.slice(0, -1)}${signature.endsWith('0') ? '1' : '0'}`;
    const other = signInternalContext(request, { secret: randomBytes(MIN_SECRET_BYTES), now });
    for (const bad of ['not hex', signature.slice(2), flipped, other[SIGNATURE_HEADER]]) {
      expectRefused(() => verify({ ...headers, [SIGNATURE_HEADER]: bad }), 'bad_signature', 401);
    }
  });

  it('refuses a context changed after signing with 401', () => {
    const headers = sign();
    const forged = sign({ userId: '00000000-0000-4000-8000-0000000000b2' });
    expectRefused(() => verify({ ...headers, [CONTEXT_HEADER]: forged[CONTEXT_HEADER] }), 'bad_signature', 401);
  });

  it('refuses a context whose role was changed after signing with 401', () => {
    const headers = sign();
    const forged = sign({ role: `${request.role}${word()}` });
    expectRefused(() => verify({ ...headers, [CONTEXT_HEADER]: forged[CONTEXT_HEADER] }), 'bad_signature', 401);
  });

  it('refuses a signed context whose user, role or trace is malformed with 403', () => {
    expectRefused(() => verify({ ...sign({ userId: malformed }) }), 'malformed_context', 403);
    expectRefused(() => verify({ ...sign({ role: malformed }) }), 'malformed_context', 403);
    expectRefused(() => verify({ ...sign({ traceparent: word() }) }), 'malformed_context', 403);
  });

  it('refuses a correctly signed context that carries no role with 403', () => {
    // Signed by hand, since the signer's type needs a role
    const { userId, traceparent, method, path, body } = request;
    const bodyHash = createHash('sha256').update(body).digest('hex');
    const payload = { userId, traceparent, ts: now, nonce: randomUUID(), method, path, bodyHash };
    const context = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const signature = createHmac('sha256', secret).update(context).digest('hex');
    expectRefused(() => verify({ [CONTEXT_HEADER]: context, [SIGNATURE_HEADER]: signature }), 'malformed_context', 403);
  });

  it(`accepts a context up to ${CONTEXT_WINDOW_MS} ms either side of the clock, and refuses one further with 403`, () => {
    for (const offset of [-CONTEXT_WINDOW_MS, CONTEXT_WINDOW_MS]) {expect(verify({ ...sign({}, now + offset) })).toMatchObject({ userId: request.userId });}
    for (const offset of [-CONTEXT_WINDOW_MS - 1, CONTEXT_WINDOW_MS + 1]) {expectRefused(() => verify({ ...sign({}, now + offset) }), 'expired', 403);}
  });

  it('refuses a context signed for another method, path or body with 403', () => {
    for (const other of [{ method: 'GET' }, { path: `${request.path}${word()}` }, { body: '{}' }]) {
      expectRefused(() => verify({ ...sign(other) }), 'request_mismatch', 403);
    }
  });

  it('refuses a replay with 403, and the error never holds a header', () => {
    const cache = createReplayCache();
    const headers = sign();
    verify({ ...headers }, { cache });
    const error = refusal(() => verify({ ...headers }, { cache }));
    expect(error).toMatchObject({ reason: 'replayed', status: 403 });
    for (const value of Object.values(headers)) {expect(error.message).not.toContain(value);}
  });

  it('does not use up a nonce on a refused request', () => {
    const cache = createReplayCache();
    const headers = sign();
    expectRefused(() => verifyInternalContext(headers, { ...request, body: '{}' }, { secrets: [secret], replayCache: cache, now }), 'request_mismatch', 403);
    expect(verify({ ...headers }, { cache })).toMatchObject({ userId: request.userId });
  });

  describe('two keys, while the secret rotates', () => {
    const previous = randomBytes(MIN_SECRET_BYTES);
    const both = (headers: InternalContextHeaders) =>
      verifyInternalContext(headers, request, { secrets: [secret, previous], replayCache: createReplayCache(), now });

    it('accepts a context signed with the previous key as well as the current one', () => {
      for (const key of [secret, previous]) {
        expect(both(signInternalContext(request, { secret: key, now }))).toEqual({
          userId: request.userId,
          role: request.role,
          traceparent: request.traceparent,
        });
      }
    });

    it('refuses a context signed with a key in neither slot with 401', () => {
      const error = refusal(() => both(signInternalContext(request, { secret: randomBytes(MIN_SECRET_BYTES), now })));
      expect([error.reason, error.status]).toEqual(['bad_signature', 401]);
    });
  });

  it('refuses new nonces while the cache is full of live ones, and takes them again once those expire', () => {
    const cache = createReplayCache({ maxEntries: 1 });
    verify({ ...sign() }, { cache });
    expectRefused(() => verify({ ...sign() }, { cache }), 'replay_cache_full', 403);
    const later = now + 2 * CONTEXT_WINDOW_MS + 1;
    expect(verify({ ...sign({}, later) }, { cache, at: later })).toMatchObject({ userId: request.userId });
  });
});

describe('readContextSecret', () => {
  // Generated names and values: the reader works for any secret the source holds (ADR 0089)
  const nameOf = (): string => `CONTEXT_${randomBytes(6).toString('hex')}`;

  it('reads the secret by name from the secret source, as its bytes', async () => {
    const [name, value] = [nameOf(), randomBytes(MIN_SECRET_BYTES).toString('base64url')];
    const secret = await readContextSecret(createMemorySecretSource({ [name]: value }), name);
    expect(secret.equals(Buffer.from(value, 'utf8'))).toBe(true);
  });

  it(`refuses a secret shorter than ${MIN_SECRET_BYTES} bytes, naming the secret and not the value`, async () => {
    const [name, value] = [nameOf(), 'x'.repeat(MIN_SECRET_BYTES - 1)];
    const error = await readContextSecret(createMemorySecretSource({ [name]: value }), name).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(Error);
    expect(String(error)).toContain(name);
    expect(String(error)).not.toContain(value);
  });

  it("passes on the secret source's refusal", async () => {
    const name = nameOf();
    await expect(readContextSecret(createMemorySecretSource({}), name)).rejects.toThrow(name);
  });
});
