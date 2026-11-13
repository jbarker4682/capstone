import { Ollama } from 'ollama';
import { inSpan, type SpanOptions } from 'platform-shared-tracing';
import { ModelConfigError, ModelResponseError, ModelTimeoutError, ModelUnavailableError } from './errors.ts';

export interface ModelClientConfig {
  /** e.g. http://localhost:11434 */
  host: string;
  /** e.g. qwen3.6:27b */
  model: string;
  /** Default 120000. */
  timeoutMs?: number;
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ChatRequest {
  messages: ChatMessage[];
  /** A JSON Schema that constrains the reply. */
  format?: object;
  signal?: AbortSignal;
}

export interface ModelClient {
  /** One non-streamed reply's text. */
  chat(request: ChatRequest): Promise<string>;
}

// The client does not export its ResponseError class, so its HTTP failures are recognized by their status field
function responseStatus(error: unknown): number | undefined {
  if (error instanceof Error && 'status_code' in error && typeof error.status_code === 'number') {
    return error.status_code;
  }
  return undefined;
}

function replyContent(reply: unknown): string | undefined {
  if (typeof reply !== 'object' || reply === null || !('message' in reply)) return undefined;
  const { message } = reply;
  if (typeof message !== 'object' || message === null || !('content' in message)) return undefined;
  return typeof message.content === 'string' ? message.content : undefined;
}

/** A client for one model on one Ollama server (spec 012 contracts/ollama-lib.md). */
export function createModelClient({ host, model, timeoutMs = 120_000 }: ModelClientConfig): ModelClient {
  try {
    new URL(host);
  } catch {
    throw new ModelConfigError(`host must be a URL, got '${host}'`, 'host');
  }

  // A client span per call, a child of the caller's (spec 013 FR-017), named and attributed per the OpenTelemetry
  // generative AI semantic conventions; no prompt or reply text, which may hold user data
  const span: SpanOptions = {
    kind: 'client',
    attributes: { 'gen_ai.operation.name': 'chat', 'gen_ai.provider.name': 'ollama', 'gen_ai.request.model': model },
  };

  return {
    chat: ({ messages, format, signal }) => inSpan(`chat ${model}`, span, async () => {
      const limit = AbortSignal.timeout(timeoutMs);
      const stop = signal ? AbortSignal.any([signal, limit]) : limit;
      // The client's non-streamed chat takes no signal, so the timeout and the caller's signal ride on its fetch
      const ollama = new Ollama({
        host,
        fetch: (input, init) =>
          fetch(input, { ...init, signal: init?.signal ? AbortSignal.any([init.signal, stop]) : stop }),
      });
      let reply: unknown;
      try {
        reply = await ollama.chat({
          model,
          messages,
          stream: false,
          think: false,
          options: { temperature: 0 },
          ...(format ? { format } : {}),
        });
      } catch (error) {
        if (stop.aborted) throw new ModelTimeoutError(`no reply from ${model} within ${timeoutMs} ms or the request was cancelled`);
        const status = responseStatus(error);
        if (status !== undefined) throw new ModelResponseError(`${model} answered with HTTP ${status}`, status);
        if (error instanceof TypeError) throw new ModelUnavailableError(`cannot reach the model server at ${host}`);
        throw error;
      }
      const content = replyContent(reply);
      if (content === undefined) throw new ModelResponseError(`${model} answered without message.content`, 200);
      return content;
    }),
  };
}
