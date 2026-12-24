import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import { createFakeOllama, parseReplies } from '../fake-ollama.ts';

let server: Server;
let origin: string;

function portOf(listening: Server): number {
  const address = listening.address();
  if (typeof address === 'object' && address !== null) {return address.port;}
  throw new Error('server is not listening on a TCP port');
}

beforeEach(async () => {
  server = createFakeOllama(
    parseReplies({
      replies: {
        'list expenses': ['not json', '{"ok":true}'],
        'slow one': [{ delayMs: 200, content: 'late' }],
        'show expenses': [
          { toolCalls: [{ name: 'query_dataset', arguments: { dataset: 'expenses' } }] },
          '{"outcome":"answered"}',
        ],
        'slow tools': [{ toolCalls: [{ name: 'describe_datasets', arguments: {} }], content: 'looking', delayMs: 200 }],
        'bind results': ['{"first":"<result:0>","second":"<result:1>","none":"<result:2>"}'],
      },
      default: 'fallback',
    }),
  );
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  origin = `http://127.0.0.1:${portOf(server)}`;
});

afterEach(async () => {
  server.closeAllConnections();
  await new Promise<void>((done) => server.close(() => done()));
});

async function chat(...userMessages: string[]): Promise<unknown> {
  const messages = [{ role: 'system', content: 'rules' }, ...userMessages.map((content) => ({ role: 'user', content }))];
  const response = await fetch(`${origin}/api/chat`, {
    method: 'POST',
    body: JSON.stringify({ model: 'qwen', messages, stream: false }),
  });
  return response.json();
}

describe('fake-ollama', () => {
  it("answers in Ollama's non-streamed chat shape", async () => {
    expect(await chat('unknown prompt')).toMatchObject({
      model: 'qwen',
      message: { role: 'assistant', content: 'fallback' },
      done: true,
    });
  });

  it('picks by the first user message, one reply per attempt, the last repeating', async () => {
    expect(await chat('list expenses')).toMatchObject({ message: { content: 'not json' } });
    // A retry appends the errors as a later user message; the first one still names the prompt
    expect(await chat('list expenses', 'fix these errors')).toMatchObject({ message: { content: '{"ok":true}' } });
    expect(await chat('list expenses')).toMatchObject({ message: { content: '{"ok":true}' } });
  });

  it('waits delayMs before a delayed reply', async () => {
    const started = Date.now();
    expect(await chat('slow one')).toMatchObject({ message: { content: 'late' } });
    expect(Date.now() - started).toBeGreaterThanOrEqual(190);
  });

  it("sends a tool-call reply in Ollama's tool_calls shape, then the next reply", async () => {
    expect(await chat('show expenses')).toMatchObject({
      message: { role: 'assistant', content: '', tool_calls: [{ function: { name: 'query_dataset', arguments: { dataset: 'expenses' } } }] },
    });
    // The answer phase sends the same first user message, so it gets the next reply in the list
    const answer = await chat('show expenses');
    expect(answer).toMatchObject({ message: { content: '{"outcome":"answered"}' } });
    expect(answer).not.toHaveProperty('message.tool_calls');
  });

  it('keeps the content and waits delayMs for a tool-call reply that gives them', async () => {
    const started = Date.now();
    expect(await chat('slow tools')).toMatchObject({
      message: { content: 'looking', tool_calls: [{ function: { name: 'describe_datasets', arguments: {} } }] },
    });
    expect(Date.now() - started).toBeGreaterThanOrEqual(190);
  });

  it("binds <result:N> to the Nth distinct resultId in the request's messages, leaving a place with none as written", async () => {
    const [first, second] = [randomUUID(), randomUUID()];
    // As the plan step lists a turn's results; the repeated first id counts once
    const results = `The results of this turn: ${JSON.stringify([{ resultId: first }, { resultId: second }, { resultId: first }])}`;
    const answer = await chat('bind results', results);
    expect(answer).toMatchObject({ message: { content: JSON.stringify({ first, second, none: '<result:2>' }) } });
  });

  it('answers GET / for readiness', async () => {
    expect((await fetch(`${origin}/`)).status).toBe(200);
  });
});

describe('parseReplies', () => {
  it.each([
    [null, 'fake-ollama: expected { "replies": { ... }, "default": ... }'],
    [{ replies: { a: [] }, default: 'x' }, "fake-ollama: replies for 'a' must be a non-empty list"],
    [{ replies: { a: [3] }, default: 'x' }, "fake-ollama: replies['a'][0] must be text"],
    [{ replies: {} }, 'fake-ollama: default must be text'],
    [{ replies: { a: [{ toolCalls: [] }] }, default: 'x' }, "fake-ollama: replies['a'][0].toolCalls must be a non-empty list"],
    [{ replies: { a: [{ toolCalls: [{ arguments: {} }] }] }, default: 'x' }, "fake-ollama: replies['a'][0].toolCalls[0].name must be text"],
    [
      { replies: { a: [{ toolCalls: [{ name: 'q', arguments: [] }] }] }, default: 'x' },
      "fake-ollama: replies['a'][0].toolCalls[0].arguments must be an object",
    ],
    [{ replies: { a: [{ toolCalls: [{ name: 'q', arguments: {} }], content: 3 }] }, default: 'x' }, "fake-ollama: replies['a'][0].content must be text"],
    [
      { replies: { a: [{ toolCalls: [{ name: 'q', arguments: {} }], delayMs: -1 }] }, default: 'x' },
      "fake-ollama: replies['a'][0].delayMs must be a number of milliseconds",
    ],
  ])('rejects %j', (raw, message) => {
    expect(() => parseReplies(raw)).toThrow(message);
  });
});
