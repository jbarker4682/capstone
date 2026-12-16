// The owner's live check of the Bedrock adapter (spec 012 Phase 7, P1 step 5): three real Converse calls to Claude
// Haiku 5.5 with thinking off, recorded in full under dist/reports. It costs money and needs the owner's credentials,
// so only the uncached `live-check` target runs it, never affected or CI:
//   AWS_PROFILE=<profile> pnpm nx:local run platform-shared-service-providers:live-check
import dc from 'node:diagnostics_channel';
import { EventEmitter } from 'node:events';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { CLAUDE_HAIKU_5_5 } from '../../../language-models/claude-haiku-5-5.ts';
import type { AgentInvocationType, ClientRequest, ClientResponse } from '../../../types.ts';
import { createBedrockClient } from '../create-bedrock-client.ts';

const PROVIDER_MODEL_KEY = 'us.anthropic.claude-haiku-5-5';
// The demo's Region (spec 013)
const REGION = 'us-east-1';
const REPORT_DIR = resolve(
  import.meta.dirname,
  '../../../../../../../../dist/reports/libs/platform/shared/service-providers/live',
);
// SigV4 credentials, never written to the record
const SECRET_HEADERS = new Set(['authorization', 'x-amz-security-token']);

/** One HTTP/2 request the SDK made, as it went out and as Bedrock answered (each SDK retry is its own exchange). */
interface Exchange {
  body: Buffer[];
  requestHeaders: Record<string, string>;
  error?: string;
  responseHeaders?: Record<string, string>;
  status?: string;
}

interface ErrorRecord {
  message: string;
  name: string;
  cause?: ErrorRecord | string;
  stack?: string;
  status?: number;
}

interface CheckRecord {
  durationMs: number;
  exchanges: {
    body: string;
    requestHeaders: Record<string, string>;
    error?: string;
    responseHeaders?: Record<string, string>;
    status?: string;
  }[];
  name: string;
  passed: boolean;
  reason: string;
  request: Omit<ClientRequest, 'signal'>;
  startedAt: string;
  error?: ErrorRecord;
  response?: ClientResponse;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function headersOf(value: unknown): Record<string, string> {
  if (!isRecord(value)) {
    return {};
  }
  const entries = Object.entries(value)
    .filter(([, item]) => item !== undefined)
    .map(([key, item]): [string, string] => {
      if (SECRET_HEADERS.has(key.toLowerCase())) {
        return [key, '[redacted]'];
      }
      const rendered = Array.isArray(item) ? item.join(', ') : String(item);
      return [key, rendered];
    });
  return Object.fromEntries(entries);
}

function errorOf(error: unknown): ErrorRecord | string {
  if (!(error instanceof Error)) {
    return String(error);
  }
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
  if (!isRecord(message)) {
    return;
  }
  const { stream, headers } = message;
  if (!(stream instanceof EventEmitter)) {
    return;
  }
  const exchange: Exchange = { requestHeaders: headersOf(headers), body: [] };
  exchanges.push(exchange);
  byStream.set(stream, exchange);
  stream.on('data', (chunk: unknown) => {
    if (Buffer.isBuffer(chunk)) {
      exchange.body.push(chunk);
    } else if (typeof chunk === 'string') {
      exchange.body.push(Buffer.from(chunk));
    }
  });
});

dc.subscribe('http2.client.stream.finish', (message) => {
  if (!isRecord(message) || !(message['stream'] instanceof EventEmitter)) {
    return;
  }
  const exchange = byStream.get(message['stream']);
  if (exchange === undefined) {
    return;
  }
  const headers = headersOf(message['headers']);
  const { ':status': status, ...rest } = headers;
  if (status !== undefined) {
    exchange.status = status;
  }
  exchange.responseHeaders = rest;
});

dc.subscribe('http2.client.stream.error', (message) => {
  if (!isRecord(message) || !(message['stream'] instanceof EventEmitter)) {
    return;
  }
  const exchange = byStream.get(message['stream']);
  if (exchange !== undefined) {
    exchange.error = String(message['error']);
  }
});

type Verdict = { readonly passed: true } | { readonly passed: false; readonly reason: string };

async function check(
  name: string,
  request: Omit<ClientRequest, 'signal'>,
  verify: (response: ClientResponse) => Verdict,
): Promise<CheckRecord> {
  const client = createBedrockClient({
    languageModel: CLAUDE_HAIKU_5_5,
    providerModelKey: PROVIDER_MODEL_KEY,
    region: REGION,
  });
  const first = exchanges.length;
  const startedAt = new Date();
  const started = performance.now();
  let response: ClientResponse | undefined;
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
    exchanges: exchanges.slice(first).map(({ body, ...rest }) => ({
      ...rest,
      body: Buffer.concat(body).toString('utf8'),
    })),
  };
  if (response === undefined) {
    const failure = errorOf(error);
    return {
      ...record,
      error: typeof failure === 'string' ? { name: 'unknown', message: failure } : failure,
      passed: false,
      reason: 'the call failed',
    };
  }
  const verdict = verify(response);
  return {
    ...record,
    response,
    passed: verdict.passed,
    reason: verdict.passed ? 'as expected' : verdict.reason,
  };
}

const WEATHER_INVOCATION: AgentInvocationType = {
  name: 'get_weather',
  description: 'Gets the current temperature in degrees Celsius for a city.',
  parameters: {
    type: 'object',
    properties: { city: { type: 'string' } },
    required: ['city'],
    additionalProperties: false,
  },
};

const REPORT_SCHEMA = {
  type: 'object',
  properties: { city: { type: 'string' }, celsius: { type: 'number' } },
  required: ['city', 'celsius'],
  additionalProperties: false,
};

const TOOL_PHASE: Omit<ClientRequest, 'signal'> = {
  messages: [
    { role: 'system', content: 'You answer weather questions. Use the get_weather tool for any current temperature.' },
    { role: 'user', content: 'What is the temperature in Paris right now?' },
  ],
  tools: [WEATHER_INVOCATION],
};

const records: CheckRecord[] = [];

// Phase 1's shape: the model asks for a tool
const toolCall = await check('tool call', TOOL_PHASE, ({ toolCalls }) => {
  const call = toolCalls[0];
  if (toolCalls.length !== 1 || call?.name !== WEATHER_INVOCATION.name) {
    return { passed: false, reason: 'expected one get_weather call' };
  }
  if (!isRecord(call.arguments) || typeof call.arguments['city'] !== 'string') {
    return { passed: false, reason: 'expected a string city argument' };
  }
  return { passed: true };
});
records.push(toolCall);

// The same turn replayed with no thinking block, plus the tool's result: Claude refuses an altered replay with a 400
const call = toolCall.response?.toolCalls[0];
if (toolCall.passed && toolCall.response !== undefined && call !== undefined) {
  const replay: Omit<ClientRequest, 'signal'> = {
    ...TOOL_PHASE,
    messages: [
      ...TOOL_PHASE.messages,
      { role: 'assistant', content: toolCall.response.content, toolCalls: toolCall.response.toolCalls },
      {
        role: 'tool',
        toolCallId: call.id,
        toolName: call.name,
        content: JSON.stringify({ city: 'Paris', celsius: 18 }),
      },
    ],
  };
  records.push(
    await check('tool result replay', replay, ({ content, toolCalls }) =>
      content.trim() !== '' && toolCalls.length === 0
        ? { passed: true }
        : { passed: false, reason: 'expected a text answer and no tool call' },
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
      format: REPORT_SCHEMA,
    },
    ({ content }) => {
      let parsed: unknown;
      try {
        parsed = JSON.parse(content);
      } catch {
        return { passed: false, reason: 'the reply is not JSON' };
      }
      if (!isRecord(parsed)) {
        return { passed: false, reason: 'the reply is not a JSON object' };
      }
      const keys = Object.keys(parsed).sort();
      if (keys.join() !== Object.keys(REPORT_SCHEMA.properties).sort().join()) {
        return { passed: false, reason: `unexpected keys ${keys.join()}` };
      }
      if (typeof parsed['city'] !== 'string' || typeof parsed['celsius'] !== 'number') {
        return { passed: false, reason: 'wrong field types' };
      }
      return { passed: true };
    },
  ),
);

const passed = records.length === 3 && records.every((record) => record.passed);
await mkdir(REPORT_DIR, { recursive: true });
const file = resolve(REPORT_DIR, `converse-check-${new Date().toISOString().replaceAll(':', '-')}.json`);
const report = {
  model: PROVIDER_MODEL_KEY,
  region: REGION,
  passed,
  checks: records,
};
await writeFile(file, `${JSON.stringify(report, null, 2)}\n`);
for (const record of records) {
  console.log(`${record.passed ? 'pass' : 'FAIL'}  ${record.name}: ${record.reason} (${record.durationMs} ms)`);
}
if (records.length < 3) {
  console.log('FAIL  tool result replay: skipped, the tool call did not pass');
}
console.log(`record: ${file}`);
process.exitCode = passed ? 0 : 1;
