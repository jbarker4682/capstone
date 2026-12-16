import { readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { errorMessage } from './fixtures.ts';

/** One tool call a scripted reply asks for, as Ollama sends it: no id, arguments as an object. */
export interface FakeToolCall {
  name: string;
  arguments: Record<string, unknown>;
}

/**
 * A reply's text, the text after a delay (e.g. to pass the app's model timeout), or tool calls (spec 012 T013): a
 * reply list such as [tool calls, plan] scripts an agent turn's tool phase and then its answer phase. In the text,
 * `<result:N>` becomes the Nth distinct `resultId` in the request's messages, counted from 0.
 */
export type FakeReply =
  | string
  | { delayMs: number; content: string }
  | { toolCalls: FakeToolCall[]; content?: string; delayMs?: number };

/** The replies file (spec 011 research R5): replies per prompt, one per attempt in order, the last repeating. */
export interface FakeReplies {
  replies: Record<string, FakeReply[]>;
  default: FakeReply;
}

// Clear of a real Ollama on 11434
const DEFAULT_PORT = 11435;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseToolCalls(raw: unknown, label: string): FakeToolCall[] {
  if (!Array.isArray(raw) || raw.length === 0) throw new Error(`fake-ollama: ${label}.toolCalls must be a non-empty list`);
  return raw.map((call: unknown, index) => {
    const at = `${label}.toolCalls[${index}]`;
    if (!isRecord(call) || typeof call['name'] !== 'string' || call['name'] === '') throw new Error(`fake-ollama: ${at}.name must be text`);
    const args = call['arguments'];
    if (!isRecord(args)) throw new Error(`fake-ollama: ${at}.arguments must be an object`);
    return { name: call['name'], arguments: args };
  });
}

function parseToolReply(raw: Record<string, unknown>, label: string): FakeReply {
  const { content, delayMs } = raw;
  if (content !== undefined && typeof content !== 'string') throw new Error(`fake-ollama: ${label}.content must be text`);
  if (delayMs !== undefined && (typeof delayMs !== 'number' || delayMs < 0)) {
    throw new Error(`fake-ollama: ${label}.delayMs must be a number of milliseconds`);
  }
  return {
    toolCalls: parseToolCalls(raw['toolCalls'], label),
    ...(content === undefined ? {} : { content }),
    ...(delayMs === undefined ? {} : { delayMs }),
  };
}

function parseReply(raw: unknown, label: string): FakeReply {
  if (typeof raw === 'string') return raw;
  if (isRecord(raw) && 'toolCalls' in raw) return parseToolReply(raw, label);
  if (isRecord(raw) && typeof raw['delayMs'] === 'number' && raw['delayMs'] >= 0 && typeof raw['content'] === 'string') {
    return { delayMs: raw['delayMs'], content: raw['content'] };
  }
  throw new Error(`fake-ollama: ${label} must be text, { "delayMs": <ms>, "content": <text> } or { "toolCalls": [...] }`);
}

export function parseReplies(raw: unknown): FakeReplies {
  if (!isRecord(raw) || !isRecord(raw['replies'])) throw new Error('fake-ollama: expected { "replies": { ... }, "default": ... }');
  const replies: Record<string, FakeReply[]> = {};
  for (const [prompt, list] of Object.entries(raw['replies'])) {
    if (!Array.isArray(list) || list.length === 0) throw new Error(`fake-ollama: replies for '${prompt}' must be a non-empty list`);
    replies[prompt] = list.map((reply: unknown, index) => parseReply(reply, `replies['${prompt}'][${index}]`));
  }
  return { replies, default: parseReply(raw['default'], 'default') };
}

// The eval recordings' placeholder (apps/platform/chat/app/tests/functional/evals/eval-tools.ts): the turn's Nth result
const RESULT_TOKEN = /<result:(\d+)>/g;
// A result's id as JSON writes it, in a tool reply or the plan step's list of the turn's results (spec 012 Phase 8)
const RESULT_ID = /"resultId"\s*:\s*"([^"\\]+)"/g;

/** The distinct `resultId` values in a request's message texts, in the order they first appear. */
function resultIds(body: unknown): string[] {
  if (!isRecord(body) || !Array.isArray(body['messages'])) return [];
  const ids = new Set<string>();
  for (const message of body['messages']) {
    if (!isRecord(message) || typeof message['content'] !== 'string') continue;
    for (const [, id] of message['content'].matchAll(RESULT_ID)) if (id !== undefined) ids.add(id);
  }
  return [...ids];
}

// Every result id is new per call, so a scripted plan names results by place; a place with no result stays as written,
// and the app refuses it as it would a real model's wrong id
function bindResults(content: string, ids: readonly string[]): string {
  return content.replace(RESULT_TOKEN, (token, index: string) => ids[Number(index)] ?? token);
}

// The app retries with the earlier reply and the errors appended, so the first user message names the conversation
// across attempts (critique R2-C8)
function firstUserMessage(body: unknown): string | undefined {
  if (!isRecord(body) || !Array.isArray(body['messages'])) return undefined;
  for (const message of body['messages']) {
    if (isRecord(message) && message['role'] === 'user' && typeof message['content'] === 'string') return message['content'];
  }
  return undefined;
}

function readBody(request: IncomingMessage): Promise<unknown> {
  return new Promise((done, fail) => {
    let text = '';
    request.on('data', (chunk: Buffer) => (text += chunk.toString()));
    request.on('end', () => {
      try {
        done(JSON.parse(text));
      } catch (error) {
        fail(error);
      }
    });
    request.on('error', fail);
  });
}

/** An Ollama stand-in: `GET /` for readiness and non-streamed `POST /api/chat` answers from `replies`. */
export function createFakeOllama(replies: FakeReplies): Server {
  const attempts = new Map<string, number>();
  const pick = (prompt: string | undefined): FakeReply => {
    const list = prompt === undefined ? undefined : replies.replies[prompt];
    if (prompt === undefined || list === undefined) return replies.default;
    const attempt = attempts.get(prompt) ?? 0;
    attempts.set(prompt, attempt + 1);
    return list[Math.min(attempt, list.length - 1)] ?? replies.default;
  };

  return createServer((request, response) => {
    if (request.method === 'GET' && request.url === '/') {
      response.writeHead(200, { 'content-type': 'text/plain' }).end('Ollama is running');
      return;
    }
    if (request.method !== 'POST' || request.url !== '/api/chat') {
      response.writeHead(404).end();
      return;
    }
    readBody(request).then(
      (body) => {
        const reply = pick(firstUserMessage(body));
        const content = bindResults(typeof reply === 'string' ? reply : (reply.content ?? ''), resultIds(body));
        const delayMs = typeof reply === 'string' ? 0 : (reply.delayMs ?? 0);
        // Ollama's wire shape, which the ollama provider reads (platform-shared-service-providers
        // src/providers/ollama/create-ollama-client.ts replyToolCalls)
        const toolCalls =
          typeof reply !== 'string' && 'toolCalls' in reply
            ? { tool_calls: reply.toolCalls.map((call) => ({ function: { name: call.name, arguments: call.arguments } })) }
            : {};
        const model = isRecord(body) && typeof body['model'] === 'string' ? body['model'] : 'fake';
        const send = () => {
          response.writeHead(200, { 'content-type': 'application/json' });
          response.end(
            JSON.stringify({
              model,
              created_at: new Date().toISOString(),
              message: { role: 'assistant', content, ...toolCalls },
              done: true,
              done_reason: 'stop',
            }),
          );
        };
        if (delayMs === 0) send();
        else setTimeout(send, delayMs);
      },
      () => response.writeHead(400, { 'content-type': 'application/json' }).end('{"error":"invalid JSON"}'),
    );
  });
}

export function main(): void {
  try {
    const { values } = parseArgs({
      args: process.argv.slice(2),
      options: { replies: { type: 'string' }, port: { type: 'string' } },
      strict: true,
      allowPositionals: false,
    });
    if (values.replies === undefined) throw new Error('usage: fake-ollama --replies <file.json> [--port <n>]');
    const port = values.port === undefined ? DEFAULT_PORT : Number(values.port);
    if (!Number.isInteger(port) || port <= 0) throw new Error(`fake-ollama: --port must be a port number, not ${values.port}`);
    const replies = parseReplies(JSON.parse(readFileSync(resolve(values.replies), 'utf8')));
    createFakeOllama(replies).listen(port, '127.0.0.1', () => console.log(`fake-ollama at http://127.0.0.1:${port}`));
  } catch (error) {
    console.error(errorMessage(error));
    process.exitCode = 1;
  }
}
