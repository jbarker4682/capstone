import { randomSource, type RandomSource } from 'tools-test-isolated/generate';
import { sessionFetch } from '../session-fetch.ts';

// Generated addresses, headers and bodies: the wrapper passes on any call the page makes, whatever its route

const SEEDS = [1, 2, 3];
const UNAUTHORIZED = 401;

/** A fetch answering `status` to every call, recording what each was sent. */
function answering(status: number) {
  const calls: { input: RequestInfo | URL; init: RequestInit | undefined }[] = [];
  const send: typeof fetch = async (input, init) => {
    calls.push({ input, init });
    return new Response(null, { status });
  };
  return { send, calls };
}

const pathOf = (random: RandomSource) => `/${random.key()}/${random.key()}`;

/** Any HTTP status a response can have but `401`. */
function otherStatus(random: RandomSource): number {
  const status = random.int(200, 599);
  return status === UNAUTHORIZED ? otherStatus(random) : status;
}

describe.each(SEEDS)('sessionFetch (seed %i)', (seed) => {
  it("adds credentials 'same-origin' and keeps the caller's address and other options", async () => {
    const random = randomSource(seed);
    const path = pathOf(random);
    const init: RequestInit = { method: random.pick(['POST', 'PUT', 'DELETE']), headers: { [random.key()]: random.word() }, body: random.word() };
    const { send, calls } = answering(200);
    await sessionFetch(send, () => {})(path, init);
    expect(calls).toEqual([{ input: path, init: { ...init, credentials: 'same-origin' } }]);
  });

  it("adds it to a call with no options, and over a caller's own credentials", async () => {
    const random = randomSource(seed);
    const [bare, omitting] = [pathOf(random), pathOf(random)];
    const { send, calls } = answering(200);
    const api = sessionFetch(send, () => {});
    await api(bare);
    await api(omitting, { credentials: 'omit' });
    expect(calls).toEqual([
      { input: bare, init: { credentials: 'same-origin' } },
      { input: omitting, init: { credentials: 'same-origin' } },
    ]);
  });

  it('a 401 calls onUnauthorized once and still hands the response back', async () => {
    const onUnauthorized = vi.fn();
    const { send } = answering(UNAUTHORIZED);
    const response = await sessionFetch(send, onUnauthorized)(pathOf(randomSource(seed)));
    expect(onUnauthorized).toHaveBeenCalledOnce();
    expect(response.status).toBe(UNAUTHORIZED);
  });

  it('any other status, the other sign-in refusals included, does not call it', async () => {
    const random = randomSource(seed);
    // 403 and 503 are the chat contract's forbidden and unavailable: the session is still good
    const statuses = [403, 503, ...Array.from({ length: 5 }, () => otherStatus(random))];
    const onUnauthorized = vi.fn();
    for (const status of statuses) {
      const response = await sessionFetch(answering(status).send, onUnauthorized)(pathOf(random));
      expect(response.status).toBe(status);
    }
    expect(onUnauthorized).not.toHaveBeenCalled();
  });
});
