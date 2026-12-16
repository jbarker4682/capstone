import {
  createServer,
  type IncomingHttpHeaders,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from 'node:http';
import { captureSpans, type SpanCapture } from 'tools-observability';
import { ServiceProviderConfigError } from '../../../errors/service-provider-config-error.ts';
import { ServiceProviderResponseError } from '../../../errors/service-provider-response-error.ts';
import { ServiceProviderTimeoutError } from '../../../errors/service-provider-timeout-error.ts';
import { ServiceProviderUnavailableError } from '../../../errors/service-provider-unavailable-error.ts';
import type { LanguageModel } from '../../../language-models/types.ts';
import type { AgentInvocationType, ClientMessage } from '../../../types.ts';
import { createAnthropicClient } from '../create-anthropic-client.ts';
import type { AnthropicClientConfig } from '../types.ts';

// A local server stands in for the Messages API: the adapter's mapping, ids, errors and spans are ours to test; the
// SDK's transport, retries and headers are not (#272)
type Handler = (res: ServerResponse) => void;

const MODEL_KEY = 'test-model';
const TEST_MODEL: LanguageModel = { isThinkingDisabled: false, name: 'test-model' };
const NO_THINKING_MODEL: LanguageModel = { isThinkingDisabled: true, name: 'test-model-no-thinking' };
const KEY = 'test-key-from-the-secret-source';

let server: Server;
let baseURL: string;
let handler: Handler;
let received: { path: string; headers: IncomingHttpHeaders; body: unknown } | undefined;

function readJson(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let text = '';
    req.on('data', (chunk: Buffer) => {
      text += chunk.toString();
    });
    req.on('end', () => resolve(text === '' ? undefined : JSON.parse(text)));
    req.on('error', reject);
  });
}

function portOf(listening: Server): number {
  const address = listening.address();
  if (typeof address === 'object' && address !== null) {
    return address.port;
  }
  throw new Error('server is not listening on a TCP port');
}

function answer(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

const USAGE = { input_tokens: 11, output_tokens: 7 };
const STOP = 'end_turn';
const reply =
  (content: unknown[], stopReason = STOP) =>
  (res: ServerResponse) =>
    answer(res, 200, {
      id: 'msg_1',
      type: 'message',
      role: 'assistant',
      model: MODEL_KEY,
      content,
      stop_reason: stopReason,
      stop_sequence: null,
      usage: USAGE,
    });

const failure = (status: number) => (res: ServerResponse) =>
  answer(res, status, { type: 'error', error: { type: 'invalid_request_error', message: 'bad' } });

function client(overrides: Partial<AnthropicClientConfig> = {}) {
  return createAnthropicClient({
    languageModel: TEST_MODEL,
    providerModelKey: MODEL_KEY,
    apiKey: () => Promise.resolve(KEY),
    baseURL,
    maxRetries: 0,
    ...overrides,
  });
}

function sent(): Record<string, unknown> {
  const body = received?.body;
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new Error('no JSON body was received');
  }
  return Object.fromEntries(Object.entries(body));
}

beforeAll(async () => {
  server = createServer((req, res) => {
    void readJson(req).then((body) => {
      received = { path: req.url ?? '', headers: req.headers, body };
      handler(res);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseURL = `http://127.0.0.1:${portOf(server)}`;
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

beforeEach(() => {
  received = undefined;
  handler = reply([{ type: 'text', text: 'hello' }]);
});

const TOOL: AgentInvocationType = {
  name: 'read_rows',
  description: 'Reads rows',
  parameters: {
    type: 'object',
    properties: { source: { type: 'string' } },
    required: ['source'],
  },
};

describe('createAnthropicClient', () => {
  it('sends the system text apart, the token limit, no sampling fields, and no thinking field unless disabled', async () => {
    const maxTokens = 321;
    const messages: ClientMessage[] = [
      { role: 'system', content: 'be brief' },
      { role: 'user', content: 'hi' },
    ];
    const created = client({ maxTokens });
    expect(created.languageModel).toBe(TEST_MODEL);
    expect(created.providerModelKey).toBe(MODEL_KEY);
    const response = await created.chat({ messages });
    expect(response).toEqual({ content: 'hello', toolCalls: [] });
    expect(received?.path).toBe('/v1/messages');
    const body = sent();
    expect(body['model']).toBe(MODEL_KEY);
    expect(body['max_tokens']).toBe(maxTokens);
    expect(body['system']).toEqual([{ type: 'text', text: 'be brief' }]);
    expect(body['messages']).toEqual([{ role: 'user', content: [{ type: 'text', text: 'hi' }] }]);
    for (const sampling of ['temperature', 'top_p', 'top_k', 'thinking']) {
      expect(body).not.toHaveProperty(sampling);
    }

    await client({ languageModel: NO_THINKING_MODEL }).chat({ messages });
    expect(sent()['thinking']).toEqual({ type: 'disabled' });
  });

  it('sends the key the apiKey function returns', async () => {
    await client().chat({ messages: [{ role: 'user', content: 'q' }] });
    expect(JSON.stringify(received?.headers)).toContain(KEY);
  });

  it('sends tools with their input schema, and a format as a JSON schema output', async () => {
    await client().chat({ messages: [{ role: 'user', content: 'q' }], tools: [TOOL] });
    expect(sent()['tools']).toEqual([{ name: TOOL.name, description: TOOL.description, input_schema: TOOL.parameters }]);

    const format = {
      type: 'object',
      properties: { title: { type: 'string' } },
      required: ['title'],
      additionalProperties: false,
    };
    await client().chat({ messages: [{ role: 'user', content: 'q' }], format });
    expect(sent()['output_config']).toEqual({ format: { type: 'json_schema', schema: format } });
    expect(sent()).not.toHaveProperty('tools');
  });

  it("keeps Claude's tool-use ids, echoes them back, and merges consecutive messages of one role", async () => {
    const use = { type: 'tool_use', id: 'toolu_abc', name: TOOL.name, input: { source: 'a' } };
    handler = reply([{ type: 'text', text: 'checking' }, use], 'tool_use');
    const first = await client().chat({ messages: [{ role: 'user', content: 'q' }], tools: [TOOL] });
    expect(first.toolCalls).toEqual([{ id: use.id, name: use.name, arguments: use.input }]);

    handler = reply([{ type: 'text', text: 'done' }]);
    const call = first.toolCalls[0];
    if (call === undefined) {
      throw new Error('no tool call came back');
    }
    await client().chat({
      messages: [
        { role: 'user', content: 'q' },
        { role: 'assistant', content: first.content, toolCalls: first.toolCalls },
        { role: 'tool', toolCallId: call.id, toolName: call.name, content: 'rows A' },
        { role: 'tool', toolCallId: call.id, toolName: call.name, content: 'rows B' },
        { role: 'user', content: 'and then' },
        { role: 'assistant', content: '', toolCalls: first.toolCalls },
      ],
      tools: [TOOL],
    });
    expect(sent()['messages']).toEqual([
      { role: 'user', content: [{ type: 'text', text: 'q' }] },
      {
        role: 'assistant',
        content: [
          { type: 'text', text: first.content },
          { type: 'tool_use', id: use.id, name: use.name, input: use.input },
        ],
      },
      {
        role: 'user',
        content: [
          { type: 'tool_result', tool_use_id: call.id, content: 'rows A' },
          { type: 'tool_result', tool_use_id: call.id, content: 'rows B' },
          { type: 'text', text: 'and then' },
        ],
      },
      { role: 'assistant', content: [{ type: 'tool_use', id: use.id, name: use.name, input: use.input }] },
    ]);
  });

  it.each<[string, () => Promise<unknown>, string]>([
    ['format with tools', () => client().chat({ messages: [], tools: [TOOL], format: {} }), 'format'],
    [
      'tool parameters that are not an object schema',
      () => client().chat({ messages: [], tools: [{ ...TOOL, parameters: { type: 'string' } }] }),
      'tools',
    ],
    [
      'tool-call arguments that are not an object',
      () =>
        client().chat({
          messages: [{ role: 'assistant', content: '', toolCalls: [{ id: 'x', name: 'n', arguments: 'text' }] }],
        }),
      'messages',
    ],
    ['a baseURL that is not a URL', () => Promise.resolve().then(() => client({ baseURL: 'not a url' })), 'baseURL'],
    ['a blank providerModelKey', () => Promise.resolve().then(() => client({ providerModelKey: ' ' })), 'providerModelKey'],
  ])('refuses %s before any request', async (_case, run, setting) => {
    const error = await run().catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ServiceProviderConfigError);
    expect(error).toMatchObject({ setting });
    expect(received).toBeUndefined();
  });

  it.each([400, 529])('turns HTTP %i into ServiceProviderResponseError with its status', async (status) => {
    handler = failure(status);
    const error = await client()
      .chat({ messages: [{ role: 'user', content: 'q' }] })
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ServiceProviderResponseError);
    expect(error).toMatchObject({ status });
  });

  it('times out, and stops when the caller aborts', async () => {
    handler = () => undefined;
    await expect(client({ timeoutInMs: 50 }).chat({ messages: [{ role: 'user', content: 'q' }] })).rejects.toBeInstanceOf(
      ServiceProviderTimeoutError,
    );
    const abort = new AbortController();
    const pending = client().chat({ messages: [{ role: 'user', content: 'q' }], signal: abort.signal });
    abort.abort();
    await expect(pending).rejects.toBeInstanceOf(ServiceProviderTimeoutError);
  });

  it('sends to the URL it is given, never to ANTHROPIC_BASE_URL', async () => {
    let elsewhere = 0;
    const other = createServer((_req, res) => {
      elsewhere += 1;
      answer(res, 500, {});
    });
    await new Promise<void>((resolve) => other.listen(0, '127.0.0.1', resolve));
    vi.stubEnv('ANTHROPIC_BASE_URL', `http://127.0.0.1:${portOf(other)}`);
    try {
      await expect(client().chat({ messages: [{ role: 'user', content: 'q' }] })).resolves.toEqual({
        content: 'hello',
        toolCalls: [],
      });
      expect(received?.path).toBe('/v1/messages');
      expect(elsewhere).toBe(0);
    } finally {
      vi.unstubAllEnvs();
      other.closeAllConnections();
      await new Promise<void>((resolve) => other.close(() => resolve()));
    }
  });

  it('reports an unreachable server as ServiceProviderUnavailableError', async () => {
    const closed = createServer();
    await new Promise<void>((resolve) => closed.listen(0, '127.0.0.1', resolve));
    const port = portOf(closed);
    await new Promise<void>((resolve) => closed.close(() => resolve()));
    await expect(
      client({ baseURL: `http://127.0.0.1:${port}` }).chat({ messages: [{ role: 'user', content: 'q' }] }),
    ).rejects.toBeInstanceOf(ServiceProviderUnavailableError);
  });

  describe('spans', () => {
    let spans: SpanCapture;

    beforeEach(() => {
      spans = captureSpans();
    });

    afterEach(async () => {
      await spans.stop();
    });

    it('records one client span with the gen_ai attributes, usage and finish reason, and no user text', async () => {
      const texts = {
        prompt: 'secret prompt',
        argument: 'secret argument',
        result: 'secret result',
        reply: 'secret reply',
      };
      handler = reply([{ type: 'text', text: texts.reply }]);
      await client().chat({
        messages: [
          { role: 'user', content: texts.prompt },
          { role: 'assistant', content: '', toolCalls: [{ id: 'call-1', name: TOOL.name, arguments: { source: texts.argument } }] },
          { role: 'tool', toolCallId: 'call-1', toolName: TOOL.name, content: texts.result },
        ],
        tools: [TOOL],
      });
      const recorded = JSON.stringify(spans.spans().map((span) => span.attributes));
      for (const text of Object.values(texts)) {
        expect(recorded).not.toContain(text);
      }
      const [span] = spans.spans();
      expect(spans.spans()).toHaveLength(1);
      expect(span?.name).toBe(`chat ${MODEL_KEY}`);
      expect(span?.attributes).toEqual({
        'gen_ai.operation.name': 'chat',
        'gen_ai.provider.name': 'anthropic',
        'gen_ai.request.model': MODEL_KEY,
        'gen_ai.usage.input_tokens': USAGE.input_tokens,
        'gen_ai.usage.output_tokens': USAGE.output_tokens,
        'gen_ai.response.finish_reasons': [STOP],
      });
    });

    it('marks the span failed with the error type', async () => {
      handler = failure(400);
      await client()
        .chat({ messages: [{ role: 'user', content: 'q' }] })
        .catch(() => undefined);
      expect(spans.spans()[0]?.attributes['error.type']).toBe(ServiceProviderResponseError.name);
    });
  });
});
