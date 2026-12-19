import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { expect, test } from 'tools-test-e2e';
import { CHAT_MAIN, chatSettings } from './service-settings.ts';

// Spec 012 T033: a turn on the real stack. The fake model asks the real data service for the local user's seeded
// expenses (fixtures/model-replies.json), so every figure checked here was read from the database

const PROMPT = 'Show my expenses and how many there are';
// Its own port: the rate-limit case runs on its own server
const RATE_LIMITED_PORT = 4363;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The value at `path` in a JSON body, or undefined; the body is the service's, read only as far as a test needs. */
function at(value: unknown, ...path: readonly (string | number)[]): unknown {
  let node = value;
  for (const key of path) {
    if (typeof key === 'number' && Array.isArray(node)) {node = node[key];}
    else if (typeof key === 'string' && isRecord(node)) {node = node[key];}
    else {return undefined;}
  }
  return node;
}

/** The named events of an SSE body (contracts/http-api.md "SSE Stream"); `: ping` comments carry none. */
function events(body: string): { readonly event: string; readonly data: unknown }[] {
  return body.split('\n\n').flatMap((block) => {
    const lines = block.split('\n');
    const event = lines.find((line) => line.startsWith('event: '))?.slice('event: '.length);
    const data = lines.find((line) => line.startsWith('data: '))?.slice('data: '.length);
    if (event === undefined || data === undefined) {return [];}
    const parsed: unknown = JSON.parse(data);
    return [{ event, data: parsed }];
  });
}

/** The value an answer's surface writes at a data path ending in `suffix` (a table's totalRows, a card's values). */
function written(answer: unknown, suffix: string): unknown {
  const messages = at(answer, 'turn', 'messages');
  const update = Array.isArray(messages)
    ? messages.find((message: unknown) => {
        const path = at(message, 'updateDataModel', 'path');
        return typeof path === 'string' && path.endsWith(suffix);
      })
    : undefined;
  return at(update, 'updateDataModel', 'value');
}

test('streams progress, then one answer whose table and card read the same rows through the data service', async ({ request }) => {
  const response = await request.post('/turns', { data: { prompt: PROMPT } });
  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toContain('text/event-stream');
  const stream = events(await response.text());
  expect(stream.map(({ event }) => event)).toEqual([...stream.slice(0, -1).map(() => 'progress'), 'answer']);
  expect(stream.length).toBeGreaterThan(1);

  const answer = stream.at(-1)?.data;
  const totalRows = written(answer, '/totalRows');
  const card = written(answer, '/values');
  expect(typeof totalRows === 'number' && totalRows > 0).toBe(true);
  // The card's one measure is the count the model asked for beside the table's query
  expect(isRecord(card) ? Object.values(card) : card).toEqual([totalRows]);

  // The turn is kept in its conversation, answered
  const kept = await request.get(`/conversations/${String(at(answer, 'conversation', 'id'))}`);
  expect(kept.status()).toBe(200);
  const turns = at(await kept.json(), 'turns');
  expect(Array.isArray(turns) ? turns.map((turn: unknown) => [at(turn, 'id'), at(turn, 'status')]) : turns).toEqual([
    [at(answer, 'turn', 'id'), 'answered'],
  ]);
});

test('refuses a request over its rate limit, before the request is read', async ({ request }) => {
  const origin = `http://127.0.0.1:${RATE_LIMITED_PORT}`;
  const service = spawn(process.execPath, [CHAT_MAIN], {
    env: { ...process.env, ...chatSettings(RATE_LIMITED_PORT), RATE_LIMIT_BURST: '1' },
    stdio: 'ignore',
  });
  try {
    await expect.poll(async () => (await request.get(`${origin}/health`).catch(() => undefined))?.status(), { timeout: 15_000 }).toBe(200);
    // A blank prompt spends the one token and is refused by the route itself; the next is refused by the limit
    const first = await request.post(`${origin}/turns`, { data: { prompt: '' } });
    expect([first.status(), await first.json()]).toEqual([400, { error: 'invalid_prompt' }]);
    const second = await request.post(`${origin}/turns`, { data: { prompt: '' } });
    expect([second.status(), await second.json()]).toEqual([429, { error: 'rate_limit_exceeded' }]);
  } finally {
    service.kill('SIGTERM');
    await once(service, 'exit');
  }
});
