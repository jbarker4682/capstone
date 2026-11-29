import { randomBytes } from 'node:crypto';
import {
  DEMO_AUDITOR_USER_ID,
  DEMO_CEO_USER_ID,
  DEMO_MANAGER_USER_ID,
  LOCAL_USER_ID,
  SYSTEM_AUDIT_USER_ID,
  SYSTEM_DB_MIGRATE_USER_ID,
} from 'platform-shared-iam-data';
import { meResponse, peopleResponse } from 'runtime-agnostic-chat-contracts';
import { createLocalAuth } from '../../src/auth/local/local-auth.ts';
import { clearedPersonCookie, LOCAL_PERSON_COOKIE } from '../../src/auth/local/person-cookie.ts';
import { PRIVATE_CACHE_CONTROL } from '../../src/server.ts';
import { chatTenant, loginOf, profileOf, quiet, scriptedTools, serveChat, type ChatServer, type ChatTenant } from './chat-server.ts';

// The local option, as AUTH_MODE=local runs it for local runs, the functional harnesses and the e2e servers (spec 014
// T008b): every request is the person the person cookie names, else the person OWNER_ID names, through the same
// active-person lookup; its routes list the active persons and choose one (#335)

/** The seeded persons a local run can act as: the local developer and the demo personas (iam's seed migrations). */
const PERSONA_IDS = [LOCAL_USER_ID, DEMO_CEO_USER_ID, DEMO_MANAGER_USER_ID, DEMO_AUDITOR_USER_ID];

let chat: ChatTenant;

beforeAll(async () => {
  chat = await chatTenant();
});

afterAll(() => chat.close());

async function withServer(work: (server: ChatServer) => Promise<void>): Promise<void> {
  const server = await serveChat(chat, { tools: scriptedTools() });
  try {
    await work(server);
  } finally {
    await server.close();
  }
}

const choose = (server: ChatServer, login: string) =>
  fetch(new URL('session', server.url), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ login }) });

// The cookie a browser sends back for a Set-Cookie value: its name=value pair alone
const sentBack = (setCookie: string | null): Record<string, string> => ({ cookie: (setCookie ?? '').split(';')[0] ?? '' });

test("OWNER_ID's default resolves to the seeded local developer: GET /me answers their profile, private", async () => {
  await withServer(async (server) => {
    const reply = await fetch(new URL('me', server.url));

    expect(reply.status).toBe(200);
    expect(reply.headers.get('cache-control')).toBe(PRIVATE_CACHE_CONTROL);
    // Both read from iam: the default login is the local developer's, with their profile's role
    expect(meResponse.parse(await reply.json())).toEqual(await profileOf(chat, LOCAL_USER_ID));
  });
});

test('GET /people lists the seeded personas by login, and no system user or unnamed person', async () => {
  const profiles = await Promise.all(PERSONA_IDS.map((userId) => profileOf(chat, userId)));
  const expected = profiles
    .map(({ login, firstName, lastName, title }) => ({ login, firstName, lastName, title }))
    .sort((left, right) => (left.login < right.login ? -1 : 1));

  await withServer(async (server) => {
    const reply = await fetch(new URL('people', server.url));

    expect(reply.status).toBe(200);
    expect(reply.headers.get('cache-control')).toBe('no-store');
    // The harness's second user has no names, so it is no active person either
    expect(peopleResponse.parse(await reply.json())).toEqual({ people: expected });
  });
});

test.each([DEMO_CEO_USER_ID, DEMO_MANAGER_USER_ID, DEMO_AUDITOR_USER_ID])('choosing the persona %s makes GET /me answer as them', async (userId) => {
  const profile = await profileOf(chat, userId);

  await withServer(async (server) => {
    const chosen = await choose(server, profile.login);
    expect(chosen.status).toBe(204);
    expect(chosen.headers.get('set-cookie')).toContain(`${LOCAL_PERSON_COOKIE}=${profile.login};`);

    const me = await fetch(new URL('me', server.url), { headers: sentBack(chosen.headers.get('set-cookie')) });
    expect(me.status).toBe(200);
    expect(meResponse.parse(await me.json())).toEqual(profile);
  });
});

test.each([
  ['an unknown login', () => Promise.resolve(`unknown.${randomBytes(6).toString('hex')}`)],
  ['a system user', () => loginOf(chat, SYSTEM_DB_MIGRATE_USER_ID)],
  ['the audit system user', () => loginOf(chat, SYSTEM_AUDIT_USER_ID)],
])('choosing %s is refused with 401 and sets no cookie', async (_case, loginFor) => {
  const login = await loginFor();

  await withServer(async (server) => {
    const reply = await choose(server, login);

    expect({ status: reply.status, json: await reply.json(), cookie: reply.headers.get('set-cookie') }).toEqual({ status: 401, json: { error: 'unauthorized' }, cookie: null });
  });
});

test('a person cookie naming a system user is refused, not trusted', async () => {
  const login = await loginOf(chat, SYSTEM_DB_MIGRATE_USER_ID);

  await withServer(async (server) => {
    const reply = await fetch(new URL('me', server.url), { headers: { cookie: `${LOCAL_PERSON_COOKIE}=${login}` } });

    expect(reply.status).toBe(401);
    expect(await reply.json()).toEqual({ error: 'unauthorized' });
  });
});

test('DELETE /session clears the person cookie, so requests act as the local developer again', async () => {
  const ceo = await profileOf(chat, DEMO_CEO_USER_ID);

  await withServer(async (server) => {
    const chosen = await choose(server, ceo.login);
    const cleared = await fetch(new URL('session', server.url), { method: 'DELETE', headers: sentBack(chosen.headers.get('set-cookie')) });

    expect(cleared.status).toBe(204);
    expect(cleared.headers.get('set-cookie')).toBe(clearedPersonCookie());
    // The cleared cookie is empty, so the browser sends none
    const me = await fetch(new URL('me', server.url));
    expect(meResponse.parse(await me.json())).toEqual(await profileOf(chat, LOCAL_USER_ID));
  });
});

test('an OWNER_ID naming a system user is refused with 401', async () => {
  const login = await loginOf(chat, SYSTEM_DB_MIGRATE_USER_ID);
  const auth = createLocalAuth({ login }, { people: () => Promise.resolve(chat.finReader), logger: quiet() });
  const server = await serveChat(chat, { tools: scriptedTools(), auth });
  try {
    const reply = await fetch(new URL('me', server.url));

    expect(reply.status).toBe(401);
    expect(await reply.json()).toEqual({ error: 'unauthorized' });
  } finally {
    await server.close();
  }
});
