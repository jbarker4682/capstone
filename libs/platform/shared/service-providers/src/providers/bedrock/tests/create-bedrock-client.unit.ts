import {
  createServer,
  type Http2Server,
  type Http2ServerRequest,
  type Http2ServerResponse,
  type ServerHttp2Session,
} from 'node:http2';
import { captureSpans, type SpanCapture } from 'tools-observability';
import { ServiceProviderConfigError } from '../../../errors/service-provider-config-error.ts';
import { ServiceProviderResponseError } from '../../../errors/service-provider-response-error.ts';
import { ServiceProviderTimeoutError } from '../../../errors/service-provider-timeout-error.ts';
import { ServiceProviderUnavailableError } from '../../../errors/service-provider-unavailable-error.ts';
import type { LanguageModel } from '../../../language-models/types.ts';
import type { AgentInvocationType, ClientMessage } from '../../../types.ts';
import { createBedrockClient } from '../create-bedrock-client.ts';
import type { BedrockClientConfig } from '../types.ts';

// A local server stands in for Bedrock's Converse endpoint: the adapter's mapping, ids, errors and spans are ours to
// test; the SDK's signing and transport are not (spec 012 Phase 7 P1). The Bedrock runtime client speaks HTTP/2 by
// default, so the stand-in is a plain-text HTTP/2 server, and the tests run the handler the adapter uses on AWS.
type Handler = (res: Http2ServerResponse) => void;

const MODEL_KEY = 'test.model-v1';
const TEST_MODEL: LanguageModel = { isThinkingDisabled: false, name: 'test-model' };
const NO_THINKING_MODEL: LanguageModel = { isThinkingDisabled: true, name: 'test-model-no-thinking' };

let server: Http2Server;
const sessions = new Set<ServerHttp2Session>();
let endpoint: string;
let handler: Handler;
let received: { path: string; body: unknown } | undefined;

function readJson(req: Http2ServerRequest): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let text = '';
    req.on('data', (chunk: Buffer) => {
      text += chunk.toString();
    });
    req.on('end', () => resolve(text === '' ? undefined : JSON.parse(text)));
    req.on('error', reject);
  });
}

function portOf(listening: Http2Server): number {
  const address = listening.address();
  if (typeof address === 'object' && address !== null) {
    return address.port;
  }
  throw new Error('server is not listening on a TCP port');
}

function answer(
  res: Http2ServerResponse,
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
): void {
  res.writeHead(status, { 'content-type': 'application/json', ...headers });
  res.end(JSON.stringify(body));
}

const USAGE = { inputTokens: 11, outputTokens: 7, totalTokens: 18 };
const STOP = 'end_turn';
const reply =
  (content: unknown[], stopReason = STOP) =>
  (res: Http2ServerResponse) =>
    answer(res, 200, {
      output: { message: { role: 'assistant', content } },
      stopReason,
      usage: USAGE,
      metrics: { latencyMs: 1 },
    });

function client(overrides: Partial<BedrockClientConfig> = {}) {
  return createBedrockClient({
    languageModel: TEST_MODEL,
    providerModelKey: MODEL_KEY,
    region: 'us-east-1',
    endpoint,
    maxAttempts: 1,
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

// Reads a nested field of the JSON the server received, which is unknown until checked
function field(value: unknown, key: string): unknown {
  if (typeof value !== 'object' || value === null) {
    return undefined;
  }
  return Object.entries(value).find(([name]) => name === key)?.[1];
}

beforeAll(async () => {
  server = createServer((req, res) => {
    void readJson(req).then((body) => {
      received = { path: req.url ?? '', body };
      handler(res);
    });
  });
  server.on('session', (session) => {
    sessions.add(session);
    session.on('close', () => sessions.delete(session));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  endpoint = `http://127.0.0.1:${portOf(server)}`;
});

afterAll(async () => {
  for (const session of sessions) {
    session.destroy();
  }
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

beforeEach(() => {
  received = undefined;
  handler = reply([{ text: 'hello' }]);
  vi.stubEnv('AWS_ACCESS_KEY_ID', 'test-key');
  vi.stubEnv('AWS_SECRET_ACCESS_KEY', 'test-secret');
  // The SDK reads the named profile instead of the keys above while AWS_PROFILE is set, so a real, possibly expired
  // login would sign the request (#288).
  vi.stubEnv('AWS_PROFILE', undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

const TOOL: AgentInvocationType = {
  name: 'query_dataset',
  description: 'Reads rows',
  parameters: {
    type: 'object',
    properties: { dataset: { type: 'string' } },
    required: ['dataset'],
  },
};

describe('createBedrockClient', () => {
  it('sends the system text apart, temperature 0, the token limit, and no thinking field unless disabled', async () => {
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
    expect(received?.path).toBe(`/model/${encodeURIComponent(MODEL_KEY)}/converse`);
    const body = sent();
    expect(body['system']).toEqual([{ text: 'be brief' }]);
    expect(body['messages']).toEqual([{ role: 'user', content: [{ text: 'hi' }] }]);
    expect(body['inferenceConfig']).toEqual({ maxTokens, temperature: 0 });
    expect(body['additionalModelRequestFields']).toBeUndefined();

    await client({ languageModel: NO_THINKING_MODEL }).chat({ messages });
    expect(sent()['additionalModelRequestFields']).toEqual({ thinking: { type: 'disabled' } });
  });

  it('sends tools as tool specs and a format as a JSON-string schema', async () => {
    await client().chat({ messages: [{ role: 'user', content: 'q' }], tools: [TOOL] });
    expect(sent()['toolConfig']).toEqual({
      tools: [
        {
          toolSpec: {
            name: TOOL.name,
            description: TOOL.description,
            inputSchema: { json: TOOL.parameters },
          },
        },
      ],
    });

    const format = {
      type: 'object',
      properties: { title: { type: 'string' } },
      required: ['title'],
    };
    await client().chat({ messages: [{ role: 'user', content: 'q' }], format });
    const textFormat = field(sent()['outputConfig'], 'textFormat');
    expect(field(textFormat, 'type')).toBe('json_schema');
    const schema = field(field(field(textFormat, 'structure'), 'jsonSchema'), 'schema');
    expect(typeof schema).toBe('string');
    expect(JSON.parse(String(schema))).toEqual(format);
  });

  it('keeps Bedrock tool-use ids, echoes them back, and merges consecutive messages of one role', async () => {
    const use = { toolUseId: 'tooluse_abc', name: TOOL.name, input: { dataset: 'expenses' } };
    handler = reply([{ text: 'checking' }, { toolUse: use }], 'tool_use');
    const first = await client().chat({ messages: [{ role: 'user', content: 'q' }], tools: [TOOL] });
    expect(first.toolCalls).toEqual([{ id: use.toolUseId, name: use.name, arguments: use.input }]);

    handler = reply([{ text: 'done' }]);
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
      ],
      tools: [TOOL],
    });
    expect(sent()['messages']).toEqual([
      { role: 'user', content: [{ text: 'q' }] },
      { role: 'assistant', content: [{ text: first.content }, { toolUse: use }] },
      {
        role: 'user',
        content: [
          { toolResult: { toolUseId: call.id, content: [{ text: 'rows A' }] } },
          { toolResult: { toolUseId: call.id, content: [{ text: 'rows B' }] } },
          { text: 'and then' },
        ],
      },
    ]);
  });

  it.each<[string, () => Promise<unknown>, string]>([
    ['format with tools', () => client().chat({ messages: [], tools: [TOOL], format: {} }), 'format'],
    ['a tool name Bedrock refuses', () => client().chat({ messages: [], tools: [{ ...TOOL, name: 'bad name' }] }), 'tools'],
    [
      'tool-call arguments that are not an object',
      () =>
        client().chat({
          messages: [{ role: 'assistant', content: '', toolCalls: [{ id: 'x', name: 'n', arguments: 'text' }] }],
        }),
      'messages',
    ],
    ['an endpoint that is not a URL', () => Promise.resolve().then(() => client({ endpoint: 'not a url' })), 'endpoint'],
    [
      'no region',
      () =>
        Promise.resolve().then(() =>
          createBedrockClient({
            languageModel: TEST_MODEL,
            providerModelKey: MODEL_KEY,
            endpoint,
          }),
        ),
      'region',
    ],
    ['a blank providerModelKey', () => Promise.resolve().then(() => client({ providerModelKey: ' ' })), 'providerModelKey'],
  ])('refuses %s before any request', async (_case, run, setting) => {
    vi.stubEnv('AWS_REGION', '');
    const error = await run().catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ServiceProviderConfigError);
    expect(error).toMatchObject({ setting });
    expect(received).toBeUndefined();
  });

  it('turns a service error into ServiceProviderResponseError with its HTTP status', async () => {
    const status = 400;
    handler = (res) => answer(res, status, { message: 'bad request' }, { 'x-amzn-errortype': 'ValidationException' });
    const error = await client()
      .chat({ messages: [{ role: 'user', content: 'q' }] })
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ServiceProviderResponseError);
    expect(error).toMatchObject({ status });
  });

  it('turns a reply without output.message into ServiceProviderResponseError with status 200', async () => {
    handler = (res) => answer(res, 200, { stopReason: STOP, usage: USAGE });
    await expect(client().chat({ messages: [{ role: 'user', content: 'q' }] })).rejects.toMatchObject({
      name: ServiceProviderResponseError.name,
      status: 200,
    });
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

  it('reports an unreachable server as ServiceProviderUnavailableError', async () => {
    const closed = createServer();
    await new Promise<void>((resolve) => closed.listen(0, '127.0.0.1', resolve));
    const port = portOf(closed);
    await new Promise<void>((resolve) => closed.close(() => resolve()));
    await expect(
      client({ endpoint: `http://127.0.0.1:${port}` }).chat({ messages: [{ role: 'user', content: 'q' }] }),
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
      handler = reply([{ text: texts.reply }]);
      await client().chat({
        messages: [
          { role: 'user', content: texts.prompt },
          { role: 'assistant', content: '', toolCalls: [{ id: 'call-1', name: TOOL.name, arguments: { dataset: texts.argument } }] },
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
        'gen_ai.provider.name': 'aws.bedrock',
        'gen_ai.request.model': MODEL_KEY,
        'gen_ai.usage.input_tokens': USAGE.inputTokens,
        'gen_ai.usage.output_tokens': USAGE.outputTokens,
        'gen_ai.response.finish_reasons': [STOP],
      });
    });

    it('marks the span failed with the error type', async () => {
      handler = (res) => answer(res, 400, { message: 'bad' }, { 'x-amzn-errortype': 'ValidationException' });
      await client()
        .chat({ messages: [{ role: 'user', content: 'q' }] })
        .catch(() => undefined);
      expect(spans.spans()[0]?.attributes['error.type']).toBe(ServiceProviderResponseError.name);
    });
  });
});
