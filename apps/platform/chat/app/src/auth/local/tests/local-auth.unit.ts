import { IncomingMessage } from 'node:http';
import { Socket } from 'node:net';
import { createLogger } from 'platform-shared-logging';
import type { Queryable } from 'platform-shared-postgres';
import { captureLogLines } from 'tools-observability';
import { randomSource } from 'tools-test-isolated/generate';
import { SEEDS } from '../../../../tests/support/generated-data.ts';
import { createLocalAuth, LOCAL_OWNER_LOGIN, localAuth, OWNER_ID } from '../local-auth.ts';
import { LOCAL_PERSON_COOKIE } from '../person-cookie.ts';

const logger = createLogger({ name: 'test', level: 'error', stream: captureLogLines().stream });
const inputs = { people: (): Promise<Queryable> => Promise.reject(new Error('no lookup here')), logger };

// A lookup that finds nobody: the refusal names the login the request acted as, so a test sees which one it was
const nobody: Queryable = { query: <T>() => Promise.resolve<T[]>([]), execute: () => Promise.resolve(0) };
const findsNobody = { people: () => Promise.resolve(nobody), logger };

function request(headers: Record<string, string> = {}): IncomingMessage {
  const message = new IncomingMessage(new Socket());
  message.headers = headers;
  return message;
}

const actedAs = (login: string) => ({ ok: false, refusal: { error: 'unauthorized', reason: 'no_active_person', login } });

describe('the local option', () => {
  it.each(['Not A Login', '1starts.with.digit', 'x', 'UPPER.case'])(`refuses the start with ${OWNER_ID.name}=%s`, (owner) => {
    expect(localAuth.read({ [OWNER_ID.name]: owner })).toEqual({ ok: false, errors: [expect.stringContaining(`${OWNER_ID.name} must be`)] });
  });

  it(`starts with no ${OWNER_ID.name}, acting as its default login`, () => {
    expect(localAuth.read({})).toEqual({ ok: true, build: expect.any(Function) });
  });

  it('declares its public routes: the person list, and choosing and clearing the person', () => {
    const routes = createLocalAuth({ login: LOCAL_OWNER_LOGIN }, inputs).routes.map(({ method, path, public: open }) => ({ method, path, open }));

    expect(routes).toEqual([
      { method: 'GET', path: '/people', open: true },
      { method: 'POST', path: '/session', open: true },
      { method: 'DELETE', path: '/session', open: true },
    ]);
  });

  it('answers unavailable, not unauthorized, when the lookup fails', async () => {
    const login = LOCAL_OWNER_LOGIN;

    await expect(createLocalAuth({ login }, inputs).resolve(request())).resolves.toEqual({
      ok: false,
      refusal: { error: 'unavailable', reason: 'lookup_failed', login },
    });
  });
});

describe.each(SEEDS)('the local option resolving a request (seed %i)', (seed) => {
  const random = randomSource(seed);
  const owner = `${random.word()}.${random.word()}`;
  // Longer than the owner's, so never the same login
  const chosen = `${owner}.${random.word()}`;
  const auth = createLocalAuth({ login: owner }, findsNobody);

  it("acts as the person cookie's login, through the active-person lookup", async () => {
    await expect(auth.resolve(request({ cookie: `${LOCAL_PERSON_COOKIE}=${chosen}` }))).resolves.toEqual(actedAs(chosen));
  });

  it(`acts as ${OWNER_ID.name}'s login with no person cookie`, async () => {
    await expect(auth.resolve(request())).resolves.toEqual(actedAs(owner));
  });

  it(`acts as ${OWNER_ID.name}'s login when the cookie breaks the login rule`, async () => {
    await expect(auth.resolve(request({ cookie: `${LOCAL_PERSON_COOKIE}=${chosen.toUpperCase()}` }))).resolves.toEqual(actedAs(owner));
  });
});
