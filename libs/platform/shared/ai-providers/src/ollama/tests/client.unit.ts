import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import {
  ModelConfigError,
  ModelResponseError,
  ModelTimeoutError,
  ModelUnavailableError,
  type ChatMessage,
  type ToolDefinition,
} from 'runtime-agnostic-shared-model-contracts';
import { captureSpans, type SpanCapture } from 'tools-observability';
import { createModelClient } from '../client.ts';

type Handler = (body: unknown, res: ServerResponse) => void;

let server: Server;
let host: string;
let handler: Handler;
let received: unknown;

function readJson(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let text = '';
    req.on('data', (chunk: Buffer) => (text += chunk.toString()));
    req.on('end', () => resolve(JSON.parse(text)));
    req.on('error', reject);
  });
}

function portOf(listening: Server): number {
  const address = listening.address();
  if (typeof address === 'object' && address !== null) {return address.port;}
  throw new Error('server is not listening on a TCP port');
}

function answer(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

const reply = (message: Record<string, unknown>) => (_body: unknown, res: ServerResponse) =>
  answer(res, 200, { model: 'm', message: { role: 'assistant', ...message }, done: true });

beforeAll(async () => {
  server = createServer((req, res) => {
    void readJson(req).then((body) => {
      received = body;
      handler(body, res);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  host = `http://127.0.0.1:${portOf(server)}`;
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

beforeEach(() => {
  received = undefined;
});

const messages: ChatMessage[] = [{ role: 'user', content: 'hello' }];
const tool: ToolDefinition = {
  name: 'query_dataset',
  description: 'Rows of one dataset',
  parameters: { type: 'object', required: ['dataset'], properties: { dataset: { type: 'string', enum: ['expenses'] } } },
};
const calls = [
  { function: { name: 'query_dataset', arguments: { dataset: 'expenses' } } },
  { function: { name: 'query_dataset', arguments: { dataset: 'categories' } } },
];

describe('createModelClient', () => {
  it('returns the reply text and sends a non-streamed, non-thinking, deterministic request', async () => {
    handler = reply({ content: 'hi' });
    const client = createModelClient({ host, model: 'm' });
    expect(await client.chat({ messages, format: { type: 'object' } })).toEqual({ content: 'hi', toolCalls: [] });
    expect(received).toMatchObject({
      model: 'm',
      messages,
      stream: false,
      think: false,
      options: { temperature: 0 },
      format: { type: 'object' },
    });
  });

  it('sends each tool as an Ollama function tool', async () => {
    handler = reply({ content: '' });
    await createModelClient({ host, model: 'm' }).chat({ messages, tools: [tool] });
    expect(received).toMatchObject({ tools: [{ type: 'function', function: tool }] });
  });

  it("returns the reply's tool calls, each with an id of its own", async () => {
    handler = reply({ content: '', tool_calls: calls });
    const { toolCalls } = await createModelClient({ host, model: 'm' }).chat({ messages, tools: [tool] });
    expect(toolCalls.map(({ name, arguments: args }) => ({ function: { name, arguments: args } }))).toEqual(calls);
    expect(new Set(toolCalls.map(({ id }) => id)).size).toBe(calls.length);
  });

  it("sends an assistant's tool calls and the tool results in Ollama's message shape", async () => {
    handler = reply({ content: 'done' });
    const [call] = calls;
    if (call === undefined) {throw new Error('the fixture has no tool call');}
    const { name, arguments: args } = call.function;
    await createModelClient({ host, model: 'm' }).chat({
      messages: [
        ...messages,
        { role: 'assistant', content: '', toolCalls: [{ id: 'call-1', name, arguments: args }] },
        { role: 'tool', toolCallId: 'call-1', toolName: name, content: '[]' },
      ],
    });
    expect(received).toMatchObject({
      messages: [...messages, { role: 'assistant', content: '', tool_calls: [call] }, { role: 'tool', content: '[]', tool_name: name }],
    });
  });

  it('sends consecutive system messages as one, joined by a newline, and every other message unchanged and in order', async () => {
    handler = reply({ content: 'done' });
    const rules: ChatMessage = { role: 'system', content: 'You read data.' };
    const date: ChatMessage = { role: 'system', content: 'Today is 2026-10-14.' };
    const answered: ChatMessage = { role: 'assistant', content: 'hi' };
    const followUp: ChatMessage = { role: 'user', content: 'and then?' };
    await createModelClient({ host, model: 'm' }).chat({ messages: [rules, date, ...messages, answered, followUp] });
    // An array matches only at its own length, so a second system message would fail this
    expect(received).toMatchObject({
      messages: [{ role: 'system', content: `${rules.content}\n${date.content}` }, ...messages, answered, followUp],
    });
  });

  it('refuses format and tools together before any request', async () => {
    const chat = createModelClient({ host, model: 'm' }).chat({ messages, tools: [tool], format: { type: 'object' } });
    await expect(chat).rejects.toMatchObject({ name: ModelConfigError.name, setting: 'format' });
    expect(received).toBeUndefined();
  });

  it("refuses a tool whose parameters are outside Ollama's declared schema before any request", async () => {
    const odd: ToolDefinition = { ...tool, parameters: { type: 'object', properties: { dataset: { type: 3 } } } };
    await expect(createModelClient({ host, model: 'm' }).chat({ messages, tools: [odd] })).rejects.toMatchObject({ name: ModelConfigError.name, setting: 'tools' });
    expect(received).toBeUndefined();
  });

  it('reports a reply whose tool calls have no name', async () => {
    handler = reply({ content: '', tool_calls: [{ function: { arguments: {} } }] });
    await expect(createModelClient({ host, model: 'm' }).chat({ messages, tools: [tool] })).rejects.toBeInstanceOf(ModelResponseError);
  });

  it('reports a non-2xx answer with its status', async () => {
    handler = (_body, res) => answer(res, 500, { error: 'model failed' });
    const error = await createModelClient({ host, model: 'm' }).chat({ messages }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ModelResponseError);
    expect(error).toMatchObject({ status: 500 });
  });

  it('reports a body without message.content', async () => {
    handler = (_body, res) => answer(res, 200, { model: 'm', done: true });
    await expect(createModelClient({ host, model: 'm' }).chat({ messages })).rejects.toBeInstanceOf(ModelResponseError);
  });

  it('gives up on a reply slower than timeoutMs', async () => {
    handler = (_body, res) => {
      setTimeout(() => answer(res, 200, { message: { role: 'assistant', content: 'late' } }), 1000);
    };
    const client = createModelClient({ host, model: 'm', timeoutMs: 200 });
    await expect(client.chat({ messages })).rejects.toBeInstanceOf(ModelTimeoutError);
  });

  it('stops when the caller aborts', async () => {
    handler = (_body, res) => {
      setTimeout(() => answer(res, 200, { message: { role: 'assistant', content: 'late' } }), 1000);
    };
    const controller = new AbortController();
    const pending = createModelClient({ host, model: 'm' }).chat({ messages, signal: controller.signal });
    controller.abort();
    await expect(pending).rejects.toBeInstanceOf(ModelTimeoutError);
  });

  it('reports a server that cannot be reached', async () => {
    const closed = createServer();
    await new Promise<void>((resolve) => closed.listen(0, '127.0.0.1', resolve));
    const port = portOf(closed);
    await new Promise<void>((resolve) => closed.close(() => resolve()));
    const client = createModelClient({ host: `http://127.0.0.1:${port}`, model: 'm' });
    await expect(client.chat({ messages })).rejects.toBeInstanceOf(ModelUnavailableError);
  });

  it('rejects a host that is not a URL before any request', () => {
    expect(() => createModelClient({ host: 'not a url', model: 'm' })).toThrow(ModelConfigError);
  });
});

describe('chat spans (spec 013 FR-017)', () => {
  let capture: SpanCapture;

  beforeEach(() => {
    capture = captureSpans();
  });

  afterEach(async () => {
    await capture.stop();
  });

  it('makes one client span per call with the generative AI attributes and no message text', async () => {
    handler = reply({ content: 'hi' });

    await createModelClient({ host, model: 'm' }).chat({ messages });

    const [span] = capture.spans();
    expect(span?.name).toBe('chat m');
    expect(span?.attributes).toEqual({ 'gen_ai.operation.name': 'chat', 'gen_ai.provider.name': 'ollama', 'gen_ai.request.model': 'm' });
  });

  it('puts no prompt, tool argument, tool result or reply text on the span', async () => {
    const texts = { prompt: 'secret prompt', argument: 'secret argument', result: 'secret result', reply: 'secret reply' };
    handler = reply({ content: texts.reply, tool_calls: [{ function: { name: tool.name, arguments: { dataset: texts.argument } } }] });

    await createModelClient({ host, model: 'm' }).chat({
      messages: [
        { role: 'user', content: texts.prompt },
        { role: 'assistant', content: '', toolCalls: [{ id: 'call-1', name: tool.name, arguments: { dataset: texts.argument } }] },
        { role: 'tool', toolCallId: 'call-1', toolName: tool.name, content: texts.result },
      ],
      tools: [tool],
    });

    const recorded = JSON.stringify(capture.spans().map((span) => span.attributes));
    for (const text of Object.values(texts)) {expect(recorded).not.toContain(text);}
  });

  it("marks a failed call's span with the error's class", async () => {
    handler = (_body, res) => answer(res, 500, { error: 'model failed' });

    await expect(createModelClient({ host, model: 'm' }).chat({ messages })).rejects.toBeInstanceOf(ModelResponseError);

    expect(capture.spans()[0]?.attributes['error.type']).toBe('ModelResponseError');
  });
});
