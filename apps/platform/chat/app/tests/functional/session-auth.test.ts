import { randomBytes, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { CognitoJwtVerifier } from 'aws-jwt-verify';
import { FetchError } from 'aws-jwt-verify/error';
import type { Fetcher } from 'aws-jwt-verify/https';
import { addExpense, ROLE_KEYS } from 'platform-shared-fin-data';
import { DEMO_CEO_USER_ID, DEMO_MANAGER_USER_ID, SYSTEM_AUDIT_USER_ID, SYSTEM_DB_MIGRATE_USER_ID, titles, withDataContext } from 'platform-shared-iam-data';
import { lookupRows } from 'platform-shared-iam-data/schema';
import { createLogger, type Logger } from 'platform-shared-logging';
import { createDatabase, DB_MIGRATOR_BASE, sql, withSettings, type Database, type Queryable } from 'platform-shared-postgres';
import { FAKE_MODEL, type ServiceProviderClient } from 'platform-shared-service-providers';
import { listConversationsResponse, meResponse } from 'runtime-agnostic-chat-contracts';
import { captureLogLines, type LogLineCapture } from 'tools-observability';
import { createJwtSigner, startTokenEndpoint, type JwtClaims, type TokenEndpoint, type TokenReplier } from 'tools-test-isolated/oauth';
import { z } from 'zod';
import type { DataSigning } from '../../src/api/turns.ts';
import type { AuthStrategy } from '../../src/auth/auth-strategy.ts';
import { cognitoAuth, createCognitoAuth } from '../../src/auth/cognito/cognito-auth.ts';
import type { CognitoSettings } from '../../src/auth/cognito/cognito-settings.ts';
import { clearedSessionCookie, SESSION_COOKIE } from '../../src/auth/cognito/session-cookie.ts';
import { PRIVATE_CACHE_CONTROL } from '../../src/server.ts';
import { chatTenant, loginOf, profileOf, scriptedTools, serveChat, type ChatTenant, type FullChatServer } from './chat-server.ts';

// The cognito option composed with a test signing key, a token endpoint stub, a test pool id and the fin reader
// (spec 014 T011): every refusal happens before any model call or business-data query, the session flow sets and
// clears the cookie, and each persona sees only their own data

const POOL = 'us-east-1_TestPool1';
const CLIENT_ID = 'test-client-id';
// The issuer the verifier expects, from the option's own input
const { issuer: ISSUER } = CognitoJwtVerifier.parseUserPoolId(POOL);
const REDIRECT_URI = 'https://demo.example.test/capstone';
const ORIGIN = new URL(REDIRECT_URI).origin;
const signer = createJwtSigner();

const bytesOf = (value: object): ArrayBuffer => new TextEncoder().encode(JSON.stringify(value)).buffer;
const keys: Fetcher = { fetch: () => Promise.resolve(bytesOf(signer.jwks)) };
const now = (): number => Math.floor(Date.now() / 1000);

// A Managed Login access token's claims (spec 014 T008a step 9)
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

const cookieOf = (token: string): Record<string, string> => ({ cookie: `${SESSION_COOKIE}=${token}` });

let chat: ChatTenant;
let migrator: Database;
let endpoint: TokenEndpoint;
// Each test sets the stub's answer; one that sets none gets a 500
let reply: TokenReplier = () => ({ status: 500, body: { error: 'no reply set' } });
let ceo: string;
let manager: string;

beforeAll(async () => {
  chat = await chatTenant();
  const login = chat.tenant.logins[DB_MIGRATOR_BASE];
  if (login === undefined) throw new Error('the test tenant lacks the migrator login');
  migrator = createDatabase(login);
  endpoint = await startTokenEndpoint((form) => reply(form));
  // The personas' logins, read from their migrated profiles
  ceo = await loginOf(chat, DEMO_CEO_USER_ID);
  manager = await loginOf(chat, DEMO_MANAGER_USER_ID);
});

afterAll(async () => {
  await endpoint.close();
  await migrator.close();
  await chat.close();
});

const settings = (changes: Partial<CognitoSettings> = {}): CognitoSettings => ({
  userPoolId: POOL,
  clientId: CLIENT_ID,
  region: 'us-east-1',
  domain: endpoint.url,
  redirectUri: REDIRECT_URI,
  ...changes,
});

interface Harness {
  readonly server: FullChatServer;
  readonly log: LogLineCapture;
  /** Each model call. */
  readonly modelCalls: unknown[];
  /** Each signing the data tools were built with. */
  readonly signings: DataSigning[];
}

// A model that is never meant to answer: a turn that reaches it fails and is still recorded, so a refusal shows as
// no call at all
function spyModel(calls: unknown[]): ServiceProviderClient {
  return {
    languageModel: FAKE_MODEL,
    providerModelKey: FAKE_MODEL.name,
    chat: (request) => {
      calls.push(request);
      return Promise.reject(new Error('no model in this test'));
    },
  };
}

async function harness(build: (logger: Logger) => AuthStrategy): Promise<Harness> {
  const log = captureLogLines();
  const logger = createLogger({ name: 'test', level: 'debug', stream: log.stream });
  const modelCalls: unknown[] = [];
  const signings: DataSigning[] = [];
  const tools = scriptedTools();
  const server = await serveChat(chat, {
    tools,
    dataTools: (signing) => {
      signings.push(signing);
      return Promise.resolve(tools);
    },
    model: spyModel(modelCalls),
    auth: build(logger),
    logger,
    serverLogger: logger,
  });
  return { server, log, modelCalls, signings };
}

const cognito = (changes: Partial<CognitoSettings> = {}, fetcher: Fetcher = keys) => (logger: Logger) =>
  createCognitoAuth(settings(changes), { people: () => Promise.resolve(chat.finReader), logger }, { fetcher });

async function withHarness<T>(build: (logger: Logger) => AuthStrategy, work: (harness: Harness) => Promise<T>): Promise<T> {
  const made = await harness(build);
  try {
    return await work(made);
  } finally {
    await made.server.close();
  }
}

// Every chat row, as the audit reader sees them, whoever owns them
async function chatRows(): Promise<number> {
  const context = { userId: SYSTEM_AUDIT_USER_ID, appId: 'platform-audit-app', appVersion: '0.1.0', traceId: randomBytes(16).toString('hex') };
  const [row] = await withDataContext(chat.auditor, context, (tx) =>
    tx.query(sql`SELECT (SELECT count(*) FROM chat.conversations) + (SELECT count(*) FROM chat.turns) AS n`, (value) => z.object({ n: z.coerce.number() }).parse(value)),
  );
  return row?.n ?? 0;
}

/** Each protected route the harness registered, as a request: its parameters filled with a generated value. */
function protectedRequests(server: FullChatServer): { method: string; path: string }[] {
  return server.routes
    .filter((route) => !('public' in route))
    .map((route) => ({ method: route.method, path: route.path.replaceAll(/:[a-zA-Z]+/g, () => randomUUID()) }));
}

async function send(server: FullChatServer, { method, path }: { method: string; path: string }, headers: Record<string, string> = {}): Promise<Response> {
  return fetch(new URL(path.slice(1), server.url), {
    method,
    headers: { 'content-type': 'application/json', ...headers },
    ...(method === 'GET' || method === 'DELETE' ? {} : { body: JSON.stringify({ prompt: 'Show my expenses' }) }),
  });
}

/** A soft-deleted person's login: a generated person, so no seeded persona is changed for the other tests. */
async function softDeletedLogin(): Promise<string> {
  const userId = randomUUID();
  const login = `p.${randomBytes(6).toString('hex')}`;
  const context = { 'ctx.user_id': SYSTEM_DB_MIGRATE_USER_ID, 'ctx.app_id': 'platform-db-migrate-app', 'ctx.app_version': '0.1.0', 'ctx.trace_id': randomBytes(16).toString('hex') };
  const [role] = ROLE_KEYS;
  const [title] = lookupRows(titles);
  if (role === undefined || title === undefined) throw new Error('fin gives no role access, or iam declares no title');
  await withSettings(migrator, context, async (tx) => {
    await tx.execute(sql`INSERT INTO iam.users (id, kind) VALUES (${userId}::uuid, 'person')`);
    await tx.execute(
      sql`INSERT INTO iam.user_profiles (user_id, display_name, login, role_id, title_id, first_name, last_name)
        VALUES (${userId}::uuid, ${login}, ${login}, ${role}, ${title.key}, 'Soft', 'Deleted')`,
    );
    await tx.execute(sql`UPDATE iam.user_profiles SET deleted_at = now() WHERE user_id = ${userId}::uuid`);
  });
  return login;
}

describe('a request without a verified caller', () => {
  const unauthorized: [string, () => Promise<Record<string, string>>, string][] = [
    ['no cookie', () => Promise.resolve({}), 'no_session'],
    ['only an Authorization header with a valid token', () => Promise.resolve({ authorization: `Bearer ${signer.sign(claims(ceo))}` }), 'no_session'],
    ['an expired token', () => Promise.resolve(cookieOf(signer.sign(claims(ceo, { exp: now() - 600, iat: now() - 1200 })))), 'expired'],
    ['a token without a scope claim', () => Promise.resolve(cookieOf(signer.sign(Object.fromEntries(Object.entries(claims(ceo)).filter(([claim]) => claim !== 'scope'))))), 'scope'],
    ['a token whose scope lacks openid', () => Promise.resolve(cookieOf(signer.sign(claims(ceo, { scope: 'aws.cognito.signin.user.admin' })))), 'scope'],
    ['an ID token', () => Promise.resolve(cookieOf(signer.sign(claims(ceo, { token_use: 'id', aud: CLIENT_ID })))), 'token_use'],
    ["another app client's token", () => Promise.resolve(cookieOf(signer.sign(claims(ceo, { client_id: 'other-client-id' })))), 'client_id'],
    ['a soft-deleted person', async () => cookieOf(signer.sign(claims(await softDeletedLogin()))), 'no_active_person'],
    ['a system user', async () => cookieOf(signer.sign(claims(await loginOf(chat, SYSTEM_DB_MIGRATE_USER_ID)))), 'no_active_person'],
    ['an unknown login', () => Promise.resolve(cookieOf(signer.sign(claims(`unknown.${randomBytes(6).toString('hex')}`)))), 'no_active_person'],
  ];

  it.each(unauthorized)('gets 401 on every protected route for %s, before any model call, tool or chat row', async (_case, headersOf, reason) => {
    await withHarness(cognito(), async ({ server, log, modelCalls, signings }) => {
      const headers = await headersOf();
      const before = await chatRows();
      const requests = protectedRequests(server);
      // GET /me is among them: the route table the harness registered, not a list restated here
      expect(requests).toContainEqual({ method: 'GET', path: '/me' });

      for (const request of requests) {
        const response = await send(server, request, headers);
        expect({ ...request, status: response.status, json: await response.json(), cache: response.headers.get('cache-control') }).toEqual({
          ...request,
          status: 401,
          json: { error: 'unauthorized' },
          cache: 'no-store',
        });
      }

      expect(modelCalls).toEqual([]);
      expect(signings).toEqual([]);
      expect(await chatRows()).toBe(before);
      const refusals = log.lines().filter((line) => line['message'] === 'auth refused');
      expect(refusals).toHaveLength(requests.length);
      for (const line of refusals) expect(line).toMatchObject({ traceId: expect.stringMatching(/^[0-9a-f]{32}$/), route: expect.any(String), status: 401, reason });
    });
  });

  it('logs the login a verified token named when it is no active person, and never the token', async () => {
    const login = `unknown.${randomBytes(6).toString('hex')}`;
    const token = signer.sign(claims(login));
    await withHarness(cognito(), async ({ server, log }) => {
      await (await send(server, { method: 'GET', path: '/me' }, cookieOf(token))).text();

      expect(log.lines()).toContainEqual(expect.objectContaining({ message: 'auth refused', route: 'GET /me', status: 401, reason: 'no_active_person', login }));
      expect(log.text()).not.toContain(token);
    });
  });

  it('reaches GET /health and POST /traces with no cookie', async () => {
    await withHarness(cognito(), async ({ server }) => {
      expect((await fetch(new URL('health', server.url))).status).toBe(200);
      const traces = await fetch(new URL('traces', server.url), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          spans: [{ traceId: randomBytes(16).toString('hex'), spanId: randomBytes(8).toString('hex'), name: 'load page', startTimeUnixNano: '1762800000000000000', endTimeUnixNano: '1762800001000000000' }],
        }),
      });
      expect(traces.status).toBe(202);
    });
  });
});

describe('the sign-in checks out of reach', () => {
  const sessionPost = (headers: Record<string, string> = { origin: ORIGIN }) => ({
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify({ code: 'test-code', codeVerifier: 'test-verifier', redirectUri: REDIRECT_URI }),
  });

  it('answers 503 when the key fetch fails, and logs it', async () => {
    const failing: Fetcher = { fetch: () => Promise.reject(new FetchError('https://keys.example.test', 'unreachable')) };
    await withHarness(cognito({}, failing), async ({ server, log }) => {
      const response = await send(server, { method: 'GET', path: '/me' }, cookieOf(signer.sign(claims(ceo))));

      expect({ status: response.status, json: await response.json() }).toEqual({ status: 503, json: { error: 'unavailable' } });
      expect(log.lines()).toContainEqual(expect.objectContaining({ message: 'auth refused', route: 'GET /me', status: 503, reason: 'keys_unreachable' }));
    });
  });

  it('answers 503 to POST /session when the token endpoint is unreachable, setting no cookie', async () => {
    const closed = createServer();
    await new Promise<void>((resolve) => closed.listen(0, '127.0.0.1', resolve));
    const address = closed.address();
    await new Promise<void>((resolve) => closed.close(() => resolve()));
    if (address === null || typeof address === 'string') throw new Error('expected a TCP address');
    await withHarness(cognito({ domain: `http://127.0.0.1:${address.port}` }), async ({ server, log }) => {
      const response = await fetch(new URL('session', server.url), sessionPost());

      expect({ status: response.status, json: await response.json(), cookie: response.headers.get('set-cookie') }).toEqual({ status: 503, json: { error: 'unavailable' }, cookie: null });
      expect(log.lines()).toContainEqual(expect.objectContaining({ message: 'session refused', route: 'POST /session', status: 503, reason: 'token_endpoint' }));
    });
  });

  it('answers 503 to protected requests and POST /session when the settings are missing, and still clears the cookie', async () => {
    const read = cognitoAuth.read({});
    if (!read.ok) throw new Error('expected the option to start without its settings');
    await withHarness(
      (logger) => read.build({ people: () => Promise.resolve(chat.finReader), logger }),
      async ({ server, log }) => {
        const me = await send(server, { method: 'GET', path: '/me' }, cookieOf(signer.sign(claims(ceo))));
        const session = await fetch(new URL('session', server.url), sessionPost());
        const ended = await fetch(new URL('session', server.url), { method: 'DELETE' });

        expect([me.status, session.status, ended.status]).toEqual([503, 503, 204]);
        expect(ended.headers.get('set-cookie')).toBe(clearedSessionCookie());
        expect(log.lines()).toContainEqual(expect.objectContaining({ level: 'error', settings: expect.any(Array) }));
        expect(log.lines()).toContainEqual(expect.objectContaining({ message: 'auth refused', status: 503, reason: 'settings' }));
      },
    );
  });
});

describe('the session flow', () => {
  const post = (server: FullChatServer, headers: Record<string, string>, body: object) =>
    fetch(new URL('session', server.url), { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  const grant = { code: 'test-code', codeVerifier: 'test-verifier', redirectUri: REDIRECT_URI };

  it("trades the code, sets the cookie for the token's lifetime, and GET /me with it answers the persona's profile", async () => {
    const token = signer.sign(claims(ceo));
    const expiresIn = 600 + Math.floor(Math.random() * 3000);
    reply = () => ({ status: 200, body: { access_token: token, id_token: 'id', refresh_token: 'refresh', token_type: 'Bearer', expires_in: expiresIn } });
    const sent = endpoint.requests.length;
    await withHarness(cognito(), async ({ server, log }) => {
      const response = await post(server, { origin: ORIGIN }, grant);

      expect(response.status).toBe(204);
      expect(response.headers.get('cache-control')).toBe('no-store');
      expect(endpoint.requests.slice(sent)).toEqual([
        { grant_type: 'authorization_code', client_id: CLIENT_ID, code: grant.code, code_verifier: grant.codeVerifier, redirect_uri: REDIRECT_URI },
      ]);
      const cookie = response.headers.get('set-cookie') ?? '';
      const [pair = '', ...attributes] = cookie.split('; ');
      expect(attributes).toContain(`Max-Age=${expiresIn}`);

      const me = await fetch(new URL('me', server.url), { headers: { cookie: pair } });
      expect(me.status).toBe(200);
      expect(me.headers.get('cache-control')).toBe(PRIVATE_CACHE_CONTROL);
      expect(meResponse.parse(await me.json())).toEqual(await profileOf(chat, DEMO_CEO_USER_ID));

      expect(log.lines()).toContainEqual(expect.objectContaining({ message: 'session started', traceId: expect.any(String), route: 'POST /session', login: ceo, expiresIn }));
      expect(log.text()).not.toContain(token);
    });
  });

  it.each<[string, Record<string, string>, object, string]>([
    ['a wrong redirectUri', { origin: ORIGIN }, { ...grant, redirectUri: 'https://demo.example.test/elsewhere' }, 'redirect_uri'],
    ['a wrong Origin', { origin: 'https://other.example.test' }, grant, 'origin'],
    ['no Origin', {}, grant, 'origin'],
  ])('refuses %s with 401 and no cookie, never calling the token endpoint', async (_case, headers, body, reason) => {
    reply = () => ({ status: 200, body: { access_token: signer.sign(claims(ceo)), expires_in: 3600 } });
    const sent = endpoint.requests.length;
    await withHarness(cognito(), async ({ server, log }) => {
      const response = await post(server, headers, body);

      expect({ status: response.status, json: await response.json(), cookie: response.headers.get('set-cookie') }).toEqual({ status: 401, json: { error: 'unauthorized' }, cookie: null });
      expect(endpoint.requests.length).toBe(sent);
      expect(log.lines()).toContainEqual(expect.objectContaining({ message: 'session refused', traceId: expect.any(String), route: 'POST /session', status: 401, reason }));
    });
  });

  it('refuses a code the token endpoint answers 400 with 401 and no cookie', async () => {
    reply = () => ({ status: 400, body: { error: 'invalid_grant' } });
    await withHarness(cognito(), async ({ server, log }) => {
      const response = await post(server, { origin: ORIGIN }, grant);

      expect({ status: response.status, json: await response.json(), cookie: response.headers.get('set-cookie') }).toEqual({ status: 401, json: { error: 'unauthorized' }, cookie: null });
      expect(log.lines()).toContainEqual(expect.objectContaining({ message: 'session refused', status: 401, reason: 'code_refused' }));
    });
  });

  // The login is logged only when the cleared cookie still verified
  it.each<[string, () => Record<string, string>, boolean]>([
    ['an expired cookie', () => cookieOf(signer.sign(claims(ceo, { exp: now() - 600, iat: now() - 1200 }))), false],
    ['a tampered cookie', () => cookieOf(`${signer.sign(claims(ceo)).slice(0, -4)}AAAA`), false],
    ['no cookie', () => ({}), false],
    ['a cookie that still verifies', () => cookieOf(signer.sign(claims(ceo))), true],
  ])('DELETE /session with %s answers 204 and clears the cookie', async (_case, headersOf, named) => {
    await withHarness(cognito(), async ({ server, log }) => {
      const response = await fetch(new URL('session', server.url), { method: 'DELETE', headers: headersOf() });

      expect(response.status).toBe(204);
      expect(response.headers.get('set-cookie')).toBe(clearedSessionCookie());
      const ended = log.lines().find((line) => line['message'] === 'session ended');
      expect(ended).toMatchObject({ traceId: expect.any(String), route: 'DELETE /session' });
      expect(ended?.['login']).toBe(named ? ceo : undefined);
    });
  });
});

describe('per-persona isolation', () => {
  const APP = { appId: 'platform-chat-app', appVersion: '0.0.1' };
  const as = <T>(userId: string, work: (tx: Queryable) => Promise<T>): Promise<T> =>
    withDataContext(chat.finWriter, { userId, ...APP, traceId: randomBytes(16).toString('hex') }, work);
  const lunch = (description: string) => ({ spentOn: '2026-11-01', description, categoryId: 'Food', amount: '12.50' });

  it("each persona lists only their own conversations, cannot read the other's row history, and signs their own user and role", async () => {
    const personas = [
      { userId: DEMO_CEO_USER_ID, login: ceo },
      { userId: DEMO_MANAGER_USER_ID, login: manager },
    ];
    await withHarness(cognito(), async ({ server, signings }) => {
      const sessions = personas.map((persona) => ({ ...persona, headers: cookieOf(signer.sign(claims(persona.login))) }));
      const started = [];
      for (const session of sessions) {
        const response = await send(server, { method: 'POST', path: '/turns' }, session.headers);
        await response.text();
        started.push(response.status);
      }
      expect(started).toEqual([200, 200]);

      const listed = [];
      for (const session of sessions) {
        const response = await send(server, { method: 'GET', path: '/conversations' }, session.headers);
        listed.push(listConversationsResponse.parse(await response.json()).conversations.map((conversation) => conversation.id));
      }
      expect(listed.map((ids) => ids.length)).toEqual([1, 1]);
      expect(listed[0]).not.toEqual(listed[1]);

      const refs = await Promise.all(personas.map((persona) => as(persona.userId, (tx) => addExpense(tx, lunch(`Lunch ${randomUUID()}`), { timeZone: 'America/New_York' }))));
      const crossed = [];
      for (const [index, session] of sessions.entries()) {
        const other = refs[1 - index]?.ref ?? '';
        const own = refs[index]?.ref ?? '';
        crossed.push([
          (await send(server, { method: 'GET', path: `/datasets/expenses/rows/${own}/history` }, session.headers)).status,
          (await send(server, { method: 'GET', path: `/datasets/expenses/rows/${other}/history` }, session.headers)).status,
        ]);
      }
      expect(crossed).toEqual([
        [200, 404],
        [200, 404],
      ]);

      // The signing carries each caller's own user and role, read from iam, never a value the client sent
      const expected = await Promise.all(personas.map(async (persona) => ({ userId: persona.userId, role: (await profileOf(chat, persona.userId)).role })));
      expect(signings.map(({ userId, role }) => ({ userId, role }))).toEqual(expected);
    });
  });
});
