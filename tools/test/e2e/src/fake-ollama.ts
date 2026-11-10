import { readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { errorMessage } from './fixtures.ts';

/** A reply's text, or the text after a delay (e.g. to pass the app's model timeout). */
export type FakeReply = string | { delayMs: number; content: string };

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

function parseReply(raw: unknown, label: string): FakeReply {
  if (typeof raw === 'string') return raw;
  if (isRecord(raw) && typeof raw['delayMs'] === 'number' && raw['delayMs'] >= 0 && typeof raw['content'] === 'string') {
    return { delayMs: raw['delayMs'], content: raw['content'] };
  }
  throw new Error(`fake-ollama: ${label} must be text or { "delayMs": <ms>, "content": <text> }`);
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
        const content = typeof reply === 'string' ? reply : reply.content;
        const model = isRecord(body) && typeof body['model'] === 'string' ? body['model'] : 'fake';
        const send = () => {
          response.writeHead(200, { 'content-type': 'application/json' });
          response.end(
            JSON.stringify({
              model,
              created_at: new Date().toISOString(),
              message: { role: 'assistant', content },
              done: true,
              done_reason: 'stop',
            }),
          );
        };
        if (typeof reply === 'string') send();
        else setTimeout(send, reply.delayMs);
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
