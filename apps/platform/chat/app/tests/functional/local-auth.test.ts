import { LOCAL_USER_ID, SYSTEM_DB_MIGRATE_USER_ID } from 'platform-shared-iam-data';
import { meResponse } from 'runtime-agnostic-chat-contracts';
import { createLocalAuth } from '../../src/auth/local/local-auth.ts';
import { PRIVATE_CACHE_CONTROL } from '../../src/server.ts';
import { chatTenant, loginOf, profileOf, quiet, scriptedTools, serveChat, type ChatTenant } from './chat-server.ts';

// The local option, as AUTH_MODE=local runs it for local runs, the functional harnesses and the e2e servers (spec 014
// T008b): no session, every request the person OWNER_ID names, through the same active-person lookup

let chat: ChatTenant;

beforeAll(async () => {
  chat = await chatTenant();
});

afterAll(() => chat.close());

test("OWNER_ID's default resolves to the seeded local developer: GET /me answers their profile, private", async () => {
  const server = await serveChat(chat, { tools: scriptedTools() });
  try {
    const reply = await fetch(new URL('me', server.url));

    expect(reply.status).toBe(200);
    expect(reply.headers.get('cache-control')).toBe(PRIVATE_CACHE_CONTROL);
    // Both read from iam: the default login is the local developer's, with their profile's role
    expect(meResponse.parse(await reply.json())).toEqual(await profileOf(chat, LOCAL_USER_ID));
  } finally {
    await server.close();
  }
});

test('the session routes are not found: the local option has none', async () => {
  const server = await serveChat(chat, { tools: scriptedTools() });
  try {
    for (const method of ['POST', 'DELETE']) {
      const reply = await fetch(new URL('session', server.url), { method, headers: { 'content-type': 'application/json' }, body: '{}' });
      expect({ method, status: reply.status, json: await reply.json() }).toEqual({ method, status: 404, json: { error: 'not_found' } });
    }
  } finally {
    await server.close();
  }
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
