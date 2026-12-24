import { createHash } from 'node:crypto';
import { randomSource } from 'tools-test-isolated/generate';
import { fakeDeps, type Answer, type SentRequest } from '../../tests/fake-deps.unit.ts';
import { cognitoSignIn } from '../cognito-sign-in.ts';
import { challengeOf } from '../pkce.ts';

const HOST = 'https://demo.example';
const VERIFIER_KEY = 'capstone.sign-in.cognito.verifier';
const STATE_KEY = 'capstone.sign-in.cognito.state';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const status = (code: number) => new Response(null, { status: code });

describe.each([1, 2, 3])('the cognito sign-in option (seed %i)', (seed) => {
  const random = randomSource(seed);
  const settings = {
    domain: `https://${random.word(4, 10)}.auth.us-east-1.amazoncognito.com`,
    clientId: random.key(),
    redirectUri: `${HOST}/capstone`,
    logoutUri: `${HOST}/capstone`,
  };
  const person = { firstName: random.word(3, 8), lastName: random.word(3, 8), login: `${random.word(3, 6)}.${random.word(3, 6)}`, title: random.word(3, 8) };
  const me = { userId: crypto.randomUUID(), role: random.word(), ...person };

  // Answers /session with 204 and /me with the person, unless a test says otherwise
  const answering =
    (overrides: { session?: Answer; me?: Answer } = {}): Answer =>
    (request) => {
      if (request.url === '/api/chat/session') {return overrides.session?.(request) ?? status(204);}
      if (request.url === '/api/chat/me') {return overrides.me?.(request) ?? json(200, me);}
      return status(404);
    };

  // A page returning from Managed Login with a code, after this tab started the sign-in
  function returning(query: Record<string, string>, answer: Answer = answering()) {
    const page = fakeDeps(`${HOST}/capstone?${new URLSearchParams(query)}#top`, answer);
    page.stored.set(VERIFIER_KEY, 'verifier-1');
    page.stored.set(STATE_KEY, 'state-1');
    return page;
  }

  describe('signIn', () => {
    it('stores a verifier and state, then leaves for /oauth2/authorize with the S256 challenge', async () => {
      const page = fakeDeps(`${HOST}/capstone`);
      await cognitoSignIn.create(settings, page.deps).signIn();
      const verifier = page.stored.get(VERIFIER_KEY) ?? '';
      const state = page.stored.get(STATE_KEY) ?? '';
      expect(verifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(state).toMatch(/^[A-Za-z0-9_-]{43}$/);
      const expected = new URLSearchParams({
        response_type: 'code',
        client_id: settings.clientId,
        redirect_uri: settings.redirectUri,
        scope: 'openid',
        code_challenge_method: 'S256',
        code_challenge: await challengeOf(verifier, globalThis.crypto),
        state,
      });
      expect(page.events).toEqual([`assign ${settings.domain}/oauth2/authorize?${expected}`]);
    });
  });

  describe('session check', () => {
    // No session: straight to Managed Login, nothing of ours shown (Phase 4 plan D8)
    it('GET /me answering 401 leaves for /oauth2/authorize at once, with a stored verifier and state', async () => {
      const page = fakeDeps(`${HOST}/capstone/chat`, answering({ me: () => json(401, { error: 'unauthorized' }) }));
      await expect(cognitoSignIn.create(settings, page.deps).session()).resolves.toEqual({ state: 'leaving' });
      const verifier = page.stored.get(VERIFIER_KEY) ?? '';
      const state = page.stored.get(STATE_KEY) ?? '';
      const authorize = new URLSearchParams({
        response_type: 'code',
        client_id: settings.clientId,
        redirect_uri: settings.redirectUri,
        scope: 'openid',
        code_challenge_method: 'S256',
        code_challenge: await challengeOf(verifier, globalThis.crypto),
        state,
      });
      expect(page.events).toEqual(['fetch GET /api/chat/me', `assign ${settings.domain}/oauth2/authorize?${authorize}`]);
    });

    it.each([
      [json(200, me), { state: 'signed-in', person }],
      [json(503, { error: 'unavailable' }), { state: 'unavailable' }],
      [status(500), { state: 'unavailable' }],
    ])('GET /me answering %s gives %j', async (response, session) => {
      const page = fakeDeps(`${HOST}/capstone/chat`, answering({ me: () => response }));
      await expect(cognitoSignIn.create(settings, page.deps).session()).resolves.toEqual(session);
      expect(page.requests).toEqual([{ url: '/api/chat/me', init: { credentials: 'same-origin' } }]);
    });

    it('a rejected GET /me gives unavailable', async () => {
      const page = fakeDeps(`${HOST}/capstone`, answering({ me: () => Promise.reject(new TypeError('network')) }));
      await expect(cognitoSignIn.create(settings, page.deps).session()).resolves.toEqual({ state: 'unavailable' });
    });

    it.each(Object.keys(person))('a 200 with no %s breaks the contract', async (field) => {
      const page = fakeDeps(`${HOST}/capstone`, answering({ me: () => json(200, { ...me, [field]: '' }) }));
      await expect(cognitoSignIn.create(settings, page.deps).session()).rejects.toThrow(`sign-in cognito: GET /me has no ${field}`);
    });
  });

  describe('return from Managed Login', () => {
    it('removes the code from the address bar first, trades it through POST /session, forgets the keys, then asks /me', async () => {
      const code = random.key();
      const page = returning({ code, state: 'state-1', keep: 'yes' });
      await expect(cognitoSignIn.create(settings, page.deps).session()).resolves.toEqual({ state: 'signed-in', person });
      expect(page.events).toEqual(['replaceState /capstone?keep=yes#top', 'fetch POST /api/chat/session', 'fetch GET /api/chat/me']);
      const post: SentRequest | undefined = page.requests[0];
      const body = String(post?.init?.body);
      expect(JSON.parse(body)).toEqual({ code, codeVerifier: 'verifier-1', redirectUri: settings.redirectUri });
      expect(post?.init).toMatchObject({ method: 'POST', credentials: 'same-origin' });
      expect(post?.init?.headers).toEqual({
        'content-type': 'application/json',
        'x-amz-content-sha256': createHash('sha256').update(body).digest('hex'),
      });
      expect(page.stored.size).toBe(0);
    });

    it.each([
      ['an error from Managed Login', { error: 'access_denied', error_description: 'x', state: 'state-1' }, answering()],
      ['a state this tab did not start', { code: 'c', state: 'state-2' }, answering()],
      ['no state', { code: 'c' }, answering()],
      ['POST /session answering 401', { code: 'c', state: 'state-1' }, answering({ session: () => json(401, { error: 'unauthorized' }) })],
      ['POST /session answering 503', { code: 'c', state: 'state-1' }, answering({ session: () => json(503, { error: 'unavailable' }) })],
      ['POST /session rejecting', { code: 'c', state: 'state-1' }, answering({ session: () => Promise.reject(new TypeError('network')) })],
    ])('%s shows the prompt with the problem, clears the keys, and never signs out', async (_case, query, answer) => {
      const page = returning(query, answer);
      const session = await cognitoSignIn.create(settings, page.deps).session();
      expect(session).toEqual({ state: 'signed-out', problem: 'Sign-in did not finish. Please try again.' });
      expect(page.events[0]).toBe('replaceState /capstone#top');
      expect(page.events.filter((event) => event.startsWith('assign') || event.includes('DELETE') || event.includes('/me'))).toEqual([]);
      expect(page.stored.size).toBe(0);
    });

    // The loop guard: Managed Login's own session would send the browser straight back, so a return never redirects
    it('a successful return whose GET /me still answers 401 shows the problem and does not redirect', async () => {
      const page = returning({ code: random.key(), state: 'state-1' }, answering({ me: () => json(401, { error: 'unauthorized' }) }));
      await expect(cognitoSignIn.create(settings, page.deps).session()).resolves.toEqual({
        state: 'signed-out',
        problem: 'Sign-in did not finish. Please try again.',
      });
      expect(page.events.filter((event) => event.startsWith('assign'))).toEqual([]);
    });

    it('a return with no stored verifier is refused before any request', async () => {
      const page = fakeDeps(`${HOST}/capstone?code=c&state=state-1`, answering());
      await expect(cognitoSignIn.create(settings, page.deps).session()).resolves.toMatchObject({ state: 'signed-out' });
      expect(page.requests).toEqual([]);
    });
  });

  describe('signOut', () => {
    const logout = `${settings.domain}/logout?${new URLSearchParams({ client_id: settings.clientId, logout_uri: settings.logoutUri })}`;

    it('clears the session cookie, then leaves for Cognito logout', async () => {
      const page = fakeDeps(`${HOST}/capstone/chat`, answering());
      await cognitoSignIn.create(settings, page.deps).signOut();
      expect(page.events).toEqual(['fetch DELETE /api/chat/session', `assign ${logout}`]);
      expect(page.requests[0]?.init).toEqual({ credentials: 'same-origin', method: 'DELETE' });
    });

    // React StrictMode runs the chat page's effects twice, so one 401 can arrive twice; a double click does the same
    it('a second call while one runs joins it: one DELETE, one navigation', async () => {
      const page = fakeDeps(`${HOST}/capstone/chat`, answering());
      const signIn = cognitoSignIn.create(settings, page.deps);
      await Promise.all([signIn.signOut(), signIn.signOut()]);
      expect(page.events).toEqual(['fetch DELETE /api/chat/session', `assign ${logout}`]);
    });

    it('leaves for Cognito logout even when DELETE /session fails', async () => {
      const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
      const page = fakeDeps(`${HOST}/capstone/chat`, answering({ session: () => Promise.reject(new TypeError('network')) }));
      await cognitoSignIn.create(settings, page.deps).signOut();
      expect(page.events).toEqual(['fetch DELETE /api/chat/session', `assign ${logout}`]);
      expect(logged).toHaveBeenCalledOnce();
      logged.mockRestore();
    });
  });

  describe('account menu', () => {
    it('is headed by the login, with one Sign out item that signs out', async () => {
      const page = fakeDeps(`${HOST}/capstone/chat`, answering());
      const menu = cognitoSignIn.create(settings, page.deps).accountMenu(person);
      expect(menu).toEqual({ heading: `Signed in as ${person.login}`, items: [{ id: 'sign-out', label: 'Sign out', onAction: expect.any(Function) }] });
      menu.items[0]?.onAction();
      const logout = `${settings.domain}/logout?${new URLSearchParams({ client_id: settings.clientId, logout_uri: settings.logoutUri })}`;
      await vi.waitFor(() => expect(page.events).toEqual(['fetch DELETE /api/chat/session', `assign ${logout}`]));
    });
  });

  it('refuses settings that are not its own, naming the problem', () => {
    expect(() => cognitoSignIn.create({ ...settings, domain: undefined }, fakeDeps(HOST).deps)).toThrow('sign-in cognito: settings.domain is required');
  });
});
