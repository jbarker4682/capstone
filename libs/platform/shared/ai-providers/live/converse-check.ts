// The owner's live check of the Bedrock adapter (spec 012 Phase 7, P1 step 5): three real Converse calls to Claude
// Haiku 5.5 with thinking off, recorded in full under dist/reports. It costs money and needs the owner's credentials,
// so only the uncached `live-check` target runs it, never affected or CI:
//   AWS_PROFILE=<profile> pnpm nx run platform-shared-ai-providers:live-check
import dc from 'node:diagnostics_channel';
import { EventEmitter } from 'node:events';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createBedrockModelClient } from '../src/bedrock/create-bedrock-model-client.ts';
import type { ChatRequest, ChatResponse, ToolDefinition } from 'runtime-agnostic-shared-model-contracts';

const MODEL = 'us.anthropic.claude-haiku-5-5';
// The demo's Region (spec 013)
const REGION = 'us-east-1';
const REPORT_DIR = resolve(import.meta.dirname, '../../../../../dist/reports/libs/platform/shared/ai-providers/live');
// SigV4 credentials, never written to the record
const SECRET_HEADERS = new Set(['authorization', 'x-amz-security-token']);

/** One HTTP/2 request the SDK made, as it went out and as Bedrock answered (each SDK retry is its own exchange). */
interface Exchange {
  requestHeaders: Record<string, string>;
  status?: string;
  responseHeaders?: Record<string, string>;
  body: Buffer[];
  error?: string;
}

interface CheckRecord {
  name: string;
  request: Omit<ChatRequest, 'signal'>;
  startedAt: string;
  durationMs: number;
  exchanges: { requestHeaders: Record<string, string>; status?: string; responseHeaders?: Record<string, string>; body: string; error?: string }[];
  response?: ChatResponse;
  error?: ErrorRecord;
  passed: boolean;
  reason: string;
}

interface ErrorRecord {
  name: string;
  message: string;
  status?: number;
  stack?: string;
  cause?: ErrorRecord | string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function headersOf(value: unknown): Record<string, string> {
  if (!isRecord(value)) {return {};}
  return Object.fromEntries(
    Object.entries(value)
      .filter(([, item]) => item !== undefined)
      .map(([key, item]) => [key, SECRET_HEADERS.has(key.toLowerCase()) ? '[redacted]' : Array.isArray(item) ? item.join(', ') : String(item)]),
  );
}

function errorOf(error: unknown): ErrorRecord | string {
  if (!(error instanceof Error)) {return String(error);}
  return {
    name: error.name,
    message: error.message,
    ...('status' in error && typeof error.status === 'number' ? { status: error.status } : {}),
    ...(error.stack === undefined ? {} : { stack: error.stack }),
    ...(error.cause === undefined ? {} : { cause: errorOf(error.cause) }),
  };
}

// The adapter keeps only an error's HTTP status, so Bedrock's own message is lost to the caller. Node's HTTP/2
// diagnostics channels show every request the SDK sends and every reply in full, without changing the adapter. A
// `data` listener here was checked against the adapter (20 replies of 200 KB): the SDK still reads each body whole.
const exchanges: Exchange[] = [];
const byStream = new Map<EventEmitter, Exchange>();
dc.subscribe('http2.client.stream.created', (message) => {
  if (!isRecord(message)) {return;}
  const { stream, headers } = message;
  if (!(stream instanceof EventEmitter)) {return;}
  const exchange: Exchange = { requestHeaders: headersOf(headers), body: [] };
  exchanges.push(exchange);
  byStream.set(stream, exchange);
  stream.on('data', (chunk: unknown) => {
    if (Buffer.isBuffer(chunk)) {exchange.body.push(chunk);}
    else if (typeof chunk === 'string') {exchange.body.push(Buffer.from(chunk));}
  });
});
dc.subscribe('http2.client.stream.finish', (message) => {
  if (!isRecord(message) || !(message['stream'] instanceof EventEmitter)) {return;}
  const exchange = byStream.get(message['stream']);
  if (exchange === undefined) {return;}
  const headers = headersOf(message['headers']);
  const { ':status': status, ...rest } = headers;
  if (status !== undefined) {exchange.status = status;}
  exchange.responseHeaders = rest;
});
dc.subscribe('http2.client.stream.error', (message) => {
  if (!isRecord(message) || !(message['stream'] instanceof EventEmitter)) {return;}
  const exchange = byStream.get(message['stream']);
  if (exchange !== undefined) {exchange.error = String(message['error']);}
});

type Verdict = { passed: true } | { passed: false; reason: string };

async function check(name: string, request: Omit<ChatRequest, 'signal'>, verify: (response: ChatResponse) => Verdict): Promise<CheckRecord> {
  const client = createBedrockModelClient({ model: MODEL, region: REGION, disableThinking: true });
  const first = exchanges.length;
  const startedAt = new Date();
  const started = performance.now();
  let response: ChatResponse | undefined;
  let error: unknown;
  try {
    response = await client.chat(request);
  } catch (caught) {
    error = caught;
  }
  const durationMs = Math.round(performance.now() - started);
  const record = {
    name,
    request,
    startedAt: startedAt.toISOString(),
    durationMs,
    exchanges: exchanges.slice(first).map(({ body, ...rest }) => ({ ...rest, body: Buffer.concat(body).toString('utf8') })),
  };
  if (response === undefined) {
    const failure = errorOf(error);
    return { ...record, error: typeof failure === 'string' ? { name: 'unknown', message: failure } : failure, passed: false, reason: 'the call failed' };
  }
  const verdict = verify(response);
  return { ...record, response, passed: verdict.passed, reason: verdict.passed ? 'as expected' : verdict.reason };
}

const weatherTool: ToolDefinition = {
  name: 'get_weather',
  description: 'Gets the current temperature in degrees Celsius for a city.',
  parameters: { type: 'object', properties: { city: { type: 'string' } }, required: ['city'], additionalProperties: false },
};
const reportSchema = {
  type: 'object',
  properties: { city: { type: 'string' }, celsius: { type: 'number' } },
  required: ['city', 'celsius'],
  additionalProperties: false,
};
const toolPhase: Omit<ChatRequest, 'signal'> = {
  messages: [
    { role: 'system', content: 'You answer weather questions. Use the get_weather tool for any current temperature.' },
    { role: 'user', content: 'What is the temperature in Paris right now?' },
  ],
  tools: [weatherTool],
};

const records: CheckRecord[] = [];

// Phase 1's shape: the model asks for a tool
const toolCall = await check('tool call', toolPhase, ({ toolCalls }) => {
  const call = toolCalls[0];
  if (toolCalls.length !== 1 || call?.name !== weatherTool.name) {return { passed: false, reason: 'expected one get_weather call' };}
  if (!isRecord(call.arguments) || typeof call.arguments['city'] !== 'string') {return { passed: false, reason: 'expected a string city argument' };}
  return { passed: true };
});
records.push(toolCall);

// The same turn replayed with no thinking block, plus the tool's result: Claude refuses an altered replay with a 400
const call = toolCall.response?.toolCalls[0];
if (toolCall.passed && toolCall.response !== undefined && call !== undefined) {
  const replay: Omit<ChatRequest, 'signal'> = {
    ...toolPhase,
    messages: [
      ...toolPhase.messages,
      { role: 'assistant', content: toolCall.response.content, toolCalls: toolCall.response.toolCalls },
      { role: 'tool', toolCallId: call.id, toolName: call.name, content: JSON.stringify({ city: 'Paris', celsius: 18 }) },
    ],
  };
  records.push(
    await check('tool result replay', replay, ({ content, toolCalls }) =>
      content.trim() !== '' && toolCalls.length === 0 ? { passed: true } : { passed: false, reason: 'expected a text answer and no tool call' },
    ),
  );
}

// Phase 2's shape: a reply constrained by a JSON Schema, checked against it field by field
records.push(
  await check(
    'format',
    {
      messages: [
        { role: 'system', content: 'You extract facts from weather reports.' },
        { role: 'user', content: 'Report: Paris is 18 degrees Celsius this afternoon.' },
      ],
      format: reportSchema,
    },
    ({ content }) => {
      let parsed: unknown;
      try {
        parsed = JSON.parse(content);
      } catch {
        return { passed: false, reason: 'the reply is not JSON' };
      }
      if (!isRecord(parsed)) {return { passed: false, reason: 'the reply is not a JSON object' };}
      const keys = Object.keys(parsed).sort();
      if (keys.join() !== Object.keys(reportSchema.properties).sort().join()) {return { passed: false, reason: `unexpected keys ${keys.join()}` };}
      if (typeof parsed['city'] !== 'string' || typeof parsed['celsius'] !== 'number') {return { passed: false, reason: 'wrong field types' };}
      return { passed: true };
    },
  ),
);

const passed = records.length === 3 && records.every((record) => record.passed);
await mkdir(REPORT_DIR, { recursive: true });
const file = resolve(REPORT_DIR, `converse-check-${new Date().toISOString().replaceAll(':', '-')}.json`);
await writeFile(file, `${JSON.stringify({ model: MODEL, region: REGION, passed, checks: records }, null, 2)}\n`);
for (const record of records) {console.log(`${record.passed ? 'pass' : 'FAIL'}  ${record.name}: ${record.reason} (${record.durationMs} ms)`);}
if (records.length < 3) {console.log('FAIL  tool result replay: skipped, the tool call did not pass');}
console.log(`record: ${file}`);
process.exitCode = passed ? 0 : 1;
