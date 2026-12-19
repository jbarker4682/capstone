import type { Server } from 'node:http';
import { createLogger } from 'platform-shared-logging';
import { meResponse, peopleResponse } from 'runtime-agnostic-chat-contracts';
import { captureLogLines, type LogLineCapture } from 'tools-observability';
import { generate, randomSource } from 'tools-test-isolated/generate';
import { SEEDS } from '../../../../tests/support/generated-data.ts';
import { createAppServer } from '../../../server.ts';
import { REFUSAL_STATUS, type Caller, type RefusalError, type Resolution } from '../../auth-strategy.ts';
import { clearedPersonCookie, LOCAL_PERSON_COOKIE, personCookie } from '../person-cookie.ts';
import { personRoutes, type PersonRoutesOptions } from '../person-routes.ts';

interface Running {
  readonly base: string;
  readonly log: LogLineCapture;
  /** Each login the active-person lookup was asked for. */
  readonly looked: string[];
}

let server: Server | undefined;

afterEach(() => {
  server?.closeAllConnections();
  server?.close();
  server = undefined;
});

// The routes alone on a server whose protected check always refuses, so a reply here is the public route's own
async function start(list: PersonRoutesOptions['list'], answer: (login: string) => Resolution): Promise<Running> {
  const log = captureLogLines();
  const logger = createLogger({ name: 'test', level: 'debug', stream: log.stream });
  const looked: string[] = [];
  const lookup = (login: string): Promise<Resolution> => {
    looked.push(login);
    return Promise.resolve(answer(login));
  };
  const listening = createAppServer({
    logger,
    resolveCaller: () => Promise.resolve({ ok: false, refusal: { error: 'unauthorized', reason: 'no_session' } }),
    routes: personRoutes({ list, resolve: lookup, logger }),
  });
  server = listening;
  await new Promise<void>((resolve) => listening.listen(0, '127.0.0.1', resolve));
  const address = listening.address();
  if (address === null || typeof address === 'string') {throw new Error('expected a TCP address');}
  return { base: `http://127.0.0.1:${address.port}`, log, looked };
}

const post = (base: string, body: string) => fetch(`${base}/session`, { method: 'POST', headers: { 'content-type': 'application/json' }, body });

const refusals: readonly RefusalError[] = ['unauthorized', 'unavailable'];

describe.each(SEEDS)('the local person routes (seed %i)', (seed) => {
  const random = randomSource(seed);
  // Generated persons with logins the rule accepts: the routes work for anyone the lookup returns
  const personOf = (index: number): Caller => ({ ...meResponse.parse(generate(meResponse, { seed: seed * 10 + index })), login: `${random.word()}.${index}` });
  const people = Array.from({ length: random.int(0, 5) }, (_, index) => personOf(index));
  const chosen = personOf(people.length);
  const found = (login: string): Resolution =>
    login === chosen.login ? { ok: true, caller: chosen } : { ok: false, refusal: { error: 'unauthorized', reason: 'no_active_person', login } };

  it('lists the persons the lookup returns, in its order, by login, names and title only, never stored', async () => {
    const { base } = await start(() => Promise.resolve(people), found);
    const reply = await fetch(`${base}/people`);

    expect(reply.status).toBe(200);
    expect(reply.headers.get('cache-control')).toBe('no-store');
    expect(peopleResponse.parse(await reply.json())).toEqual({
      people: people.map(({ login, firstName, lastName, title }) => ({ login, firstName, lastName, title })),
    });
  });

  it('answers unavailable when the list lookup fails, logging no message', async () => {
    const secret = random.key();
    const { base, log } = await start(() => Promise.reject(new Error(secret)), found);
    const reply = await fetch(`${base}/people`);

    expect({ status: reply.status, cache: reply.headers.get('cache-control'), json: await reply.json() }).toEqual({
      status: REFUSAL_STATUS.unavailable,
      cache: 'no-store',
      json: { error: 'unavailable' },
    });
    expect(log.text()).not.toContain(secret);
  });

  it('chooses an active person: 204 with the person cookie, never stored', async () => {
    const { base, looked } = await start(() => Promise.resolve(people), found);
    const reply = await post(base, JSON.stringify({ login: chosen.login }));

    expect(reply.status).toBe(204);
    expect(reply.headers.get('cache-control')).toBe('no-store');
    expect(reply.headers.get('set-cookie')).toBe(personCookie(chosen.login));
    expect(looked).toEqual([chosen.login]);
  });

  it.each(refusals)('refuses a login the lookup answers %s for, setting no cookie', async (error) => {
    const login = `${chosen.login}.${random.word()}`;
    const { base, looked } = await start(() => Promise.resolve(people), () => ({ ok: false, refusal: { error, reason: random.word(), login } }));
    const reply = await post(base, JSON.stringify({ login }));

    expect({ status: reply.status, json: await reply.json(), cookie: reply.headers.get('set-cookie') }).toEqual({ status: REFUSAL_STATUS[error], json: { error }, cookie: null });
    expect(looked).toEqual([login]);
  });

  it('refuses a login that breaks the login rule without looking it up', async () => {
    const { base, looked } = await start(() => Promise.resolve(people), found);
    const reply = await post(base, JSON.stringify({ login: chosen.login.toUpperCase() }));

    expect({ status: reply.status, json: await reply.json(), cookie: reply.headers.get('set-cookie') }).toEqual({
      status: REFUSAL_STATUS.unauthorized,
      json: { error: 'unauthorized' },
      cookie: null,
    });
    expect(looked).toEqual([]);
  });

  it.each([
    ['not JSON', () => `{${random.word()}`],
    ['a body without a login', () => '{}'],
    ['a body with another field', () => JSON.stringify({ login: chosen.login, [`${random.key()}0`]: random.word() })],
  ])('refuses %s as invalid input, setting no cookie', async (_case, body) => {
    const { base, looked } = await start(() => Promise.resolve(people), found);
    const reply = await post(base, body());

    expect({ status: reply.status, json: await reply.json(), cookie: reply.headers.get('set-cookie') }).toEqual({ status: 400, json: { error: 'invalid_input' }, cookie: null });
    expect(looked).toEqual([]);
  });

  it.each([
    ['with the person cookie', () => ({ cookie: `${LOCAL_PERSON_COOKIE}=${chosen.login}` })],
    ['without it', () => ({})],
  ])('clears the person cookie %s: 204, never stored', async (_case, headers) => {
    const { base, looked } = await start(() => Promise.resolve(people), found);
    const reply = await fetch(`${base}/session`, { method: 'DELETE', headers: headers() });

    expect(reply.status).toBe(204);
    expect(reply.headers.get('cache-control')).toBe('no-store');
    expect(reply.headers.get('set-cookie')).toBe(clearedPersonCookie());
    expect(looked).toEqual([]);
  });
});
