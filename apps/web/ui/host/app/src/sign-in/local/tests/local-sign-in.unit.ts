import { createHash } from 'node:crypto';
import { randomSource } from 'tools-test-isolated/generate';
import { fakeDeps, type Answer } from '../../tests/fake-deps.unit.ts';
import { localSignIn } from '../local-sign-in.ts';

const HOST = 'http://localhost:4200';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const status = (code: number) => new Response(null, { status: code });

describe.each([1, 2, 3])('the local sign-in option (seed %i)', (seed) => {
  const random = randomSource(seed);
  const persona = (index: number) => ({
    login: `${random.word(3, 6)}.${random.word(3, 6)}${index}`,
    firstName: random.word(3, 8),
    lastName: random.word(3, 8),
    title: random.word(3, 8),
  });
  const people = Array.from({ length: random.int(2, 4) }, (_, index) => persona(index));
  const person = random.pick(people);
  const me = { userId: crypto.randomUUID(), role: random.word(), ...person };

  // Answers /me with the person, /people with the personas and /session with 204, unless a test says otherwise
  const answering =
    (overrides: { me?: Answer; people?: Answer; session?: Answer } = {}): Answer =>
    (request) => {
      if (request.url === '/api/chat/me') {return overrides.me?.(request) ?? json(200, me);}
      if (request.url === '/api/chat/people') {return overrides.people?.(request) ?? json(200, { people });}
      if (request.url === '/api/chat/session') {return overrides.session?.(request) ?? status(204);}
      return status(404);
    };

  // A page whose session check has run, with what it recorded so far cleared
  async function signedIn(answer: Answer = answering()) {
    const page = fakeDeps(`${HOST}/capstone/chat`, answer);
    const signIn = localSignIn.create(undefined, page.deps);
    await signIn.session();
    page.events.length = 0;
    page.requests.length = 0;
    return { page, signIn };
  }

  describe('session check', () => {
    it('GET /me and GET /people both answering 200 give the person from /me, signed in', async () => {
      const page = fakeDeps(`${HOST}/capstone/chat`, answering());
      const session = await localSignIn.create(undefined, page.deps).session();
      expect(session).toEqual({ state: 'signed-in', person });
      expect(page.requests).toEqual([
        { url: '/api/chat/me', init: { credentials: 'same-origin' } },
        { url: '/api/chat/people', init: { credentials: 'same-origin' } },
      ]);
    });

    // A host run without the chat service, or one that refuses: the workspace with no name menu, as before
    it.each([
      ['GET /me answering 401', answering({ me: () => json(401, { error: 'unauthorized' }) })],
      ['GET /me answering 503', answering({ me: () => json(503, { error: 'unavailable' }) })],
      ['GET /people answering 404 (a chat service without the local option)', answering({ people: () => status(404) })],
      ['GET /me rejecting (no chat service)', answering({ me: () => Promise.reject(new TypeError('network')) })],
      ['GET /people rejecting', answering({ people: () => Promise.reject(new TypeError('network')) })],
      ['GET /me with no login', answering({ me: () => json(200, { ...me, login: '' }) })],
      ['GET /people with no people', answering({ people: () => json(200, {}) })],
      ['GET /people with a persona missing its title', answering({ people: () => json(200, { people: [{ ...person, title: undefined }] }) })],
    ])('%s gives an open session', async (_case, answer) => {
      const warned = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const page = fakeDeps(`${HOST}/capstone/chat`, answer);
      await expect(localSignIn.create(undefined, page.deps).session()).resolves.toEqual({ state: 'open' });
      expect(page.events.filter((event) => !event.startsWith('fetch GET'))).toEqual([]);
      expect(warned).toHaveBeenCalledOnce();
      warned.mockRestore();
    });
  });

  describe('account menu', () => {
    it('is headed as local only, lists every persona as name and title, and checks the current one', async () => {
      const { signIn } = await signedIn();
      expect(signIn.accountMenu(person)).toEqual({
        heading: 'Test as (local runs only)',
        selected: person.login,
        items: people.map(({ login, firstName, lastName, title }) => ({ id: login, label: `${firstName} ${lastName} · ${title}`, onAction: expect.any(Function) })),
      });
    });

    it('an item posts its login to /session, with the body hash, then reloads the page', async () => {
      const { page, signIn } = await signedIn();
      const chosen = random.pick(people);
      signIn.accountMenu(person).items.find((item) => item.id === chosen.login)?.onAction();
      await vi.waitFor(() => expect(page.events).toEqual(['fetch POST /api/chat/session', 'reload']));
      const body = String(page.requests[0]?.init?.body);
      expect(JSON.parse(body)).toEqual({ login: chosen.login });
      expect(page.requests[0]?.init).toMatchObject({ method: 'POST', credentials: 'same-origin' });
      expect(page.requests[0]?.init?.headers).toEqual({
        'content-type': 'application/json',
        'x-amz-content-sha256': createHash('sha256').update(body).digest('hex'),
      });
    });

    it.each([
      ['answering 401', () => json(401, { error: 'unauthorized' })],
      ['rejecting', () => Promise.reject(new TypeError('network'))],
    ])('an item whose POST /session is %s logs it and does not reload', async (_case, session: Answer) => {
      const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
      const { page, signIn } = await signedIn(answering({ session }));
      signIn.accountMenu(person).items[0]?.onAction();
      await vi.waitFor(() => expect(logged).toHaveBeenCalledOnce());
      expect(page.events).toEqual(['fetch POST /api/chat/session']);
      logged.mockRestore();
    });
  });

  describe('signOut', () => {
    it('clears the persona cookie, then reloads the page', async () => {
      const { page, signIn } = await signedIn();
      await signIn.signOut();
      expect(page.events).toEqual(['fetch DELETE /api/chat/session', 'reload']);
      expect(page.requests[0]?.init).toEqual({ credentials: 'same-origin', method: 'DELETE' });
    });

    // React StrictMode runs the chat page's effects twice, so one 401 can arrive twice
    it('a second call while one runs joins it: one DELETE, one reload', async () => {
      const { page, signIn } = await signedIn();
      await Promise.all([signIn.signOut(), signIn.signOut()]);
      expect(page.events).toEqual(['fetch DELETE /api/chat/session', 'reload']);
    });

    it('reloads even when DELETE /session fails', async () => {
      const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
      const { page, signIn } = await signedIn(answering({ session: () => Promise.reject(new TypeError('network')) }));
      await signIn.signOut();
      expect(page.events).toEqual(['fetch DELETE /api/chat/session', 'reload']);
      expect(logged).toHaveBeenCalledOnce();
      logged.mockRestore();
    });
  });

  it('signIn reloads the page', async () => {
    const page = fakeDeps(`${HOST}/capstone`, answering());
    await localSignIn.create(undefined, page.deps).signIn();
    expect(page.events).toEqual(['reload']);
  });
});
