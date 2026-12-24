import { randomUUID } from 'node:crypto';
import { Ollama, type ChatRequest as OllamaChatRequest, type Message, type Tool } from 'ollama';
import { inSpan, type SpanOptions } from 'platform-shared-tracing';
import {
  ModelConfigError,
  ModelResponseError,
  ModelTimeoutError,
  ModelUnavailableError,
  type ChatMessage,
  type ChatRequest,
  type ChatResponse,
  type ModelClient,
  type ModelClientConfig,
  type ToolCall,
  type ToolDefinition,
} from 'runtime-agnostic-shared-model-contracts';

export interface OllamaClientConfig extends ModelClientConfig {
  /** e.g. http://localhost:11434 */
  host: string;
}

type OllamaParameters = NonNullable<Tool['function']['parameters']>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const optional = (value: unknown, test: (present: unknown) => boolean) => value === undefined || test(value);
const isString = (value: unknown) => typeof value === 'string';
const isStrings = (value: unknown) => Array.isArray(value) && value.every(isString);

function fitsProperty(value: unknown): boolean {
  return (
    isRecord(value) &&
    optional(value['type'], (type) => isString(type) || isStrings(type)) &&
    optional(value['description'], isString) &&
    optional(value['enum'], Array.isArray)
  );
}

// Ollama declares a narrower JSON Schema than ours; a schema outside it is refused rather than sent as something else
function fitsOllama(schema: Record<string, unknown>): schema is Record<string, unknown> & OllamaParameters {
  const properties = schema['properties'];
  return (
    optional(schema['type'], isString) &&
    optional(schema['required'], isStrings) &&
    optional(properties, (present) => isRecord(present) && Object.values(present).every(fitsProperty))
  );
}

function toolOf({ name, description, parameters }: ToolDefinition): Tool {
  if (!fitsOllama(parameters)) {throw new ModelConfigError(`tool ${name}'s parameters are outside the JSON Schema Ollama accepts`, 'tools');}
  return { type: 'function', function: { name, description, parameters } };
}

function callOf({ name, arguments: args }: ToolCall): NonNullable<Message['tool_calls']>[number] {
  if (!isRecord(args)) {throw new ModelConfigError(`tool call ${name}'s arguments must be an object`, 'messages');}
  return { function: { name, arguments: args } };
}

// Ollama's messages carry no tool-call id: a tool result is matched to its call by order and tool name
function messageOf(message: ChatMessage): Message {
  switch (message.role) {
    case 'tool':
      return { role: 'tool', content: message.content, tool_name: message.toolName };
    case 'assistant':
      return message.toolCalls === undefined
        ? { role: 'assistant', content: message.content }
        : { role: 'assistant', content: message.content, tool_calls: message.toolCalls.map(callOf) };
    case 'system':
    case 'user':
      return { role: message.role, content: message.content };
  }
}

// Consecutive system messages become one: a model's chat template may take only the first message as its system
// prompt and render a second one wrongly (the chat agent sends its rules, then today's date, #326)
function joinSystem(messages: readonly ChatMessage[]): ChatMessage[] {
  const joined: ChatMessage[] = [];
  for (const message of messages) {
    const last = joined.at(-1);
    if (message.role === 'system' && last?.role === 'system') {joined[joined.length - 1] = { role: 'system', content: `${last.content}\n${message.content}` };}
    else {joined.push(message);}
  }
  return joined;
}

// The client does not export its ResponseError class, so its HTTP failures are recognized by their status field
function responseStatus(error: unknown): number | undefined {
  if (error instanceof Error && 'status_code' in error && typeof error.status_code === 'number') {
    return error.status_code;
  }
  return undefined;
}

// Ollama's tool calls have no id, so each gets one here for the agent host to pair with its result
function replyToolCalls(calls: unknown): ToolCall[] | undefined {
  if (calls === undefined) {return [];}
  if (!Array.isArray(calls)) {return undefined;}
  const found: ToolCall[] = [];
  for (const call of calls) {
    const fn = isRecord(call) ? call['function'] : undefined;
    if (!isRecord(fn) || typeof fn['name'] !== 'string') {return undefined;}
    found.push({ id: randomUUID(), name: fn['name'], arguments: fn['arguments'] });
  }
  return found;
}

function replyOf(reply: unknown): ChatResponse | undefined {
  const message = isRecord(reply) ? reply['message'] : undefined;
  if (!isRecord(message) || typeof message['content'] !== 'string') {return undefined;}
  const toolCalls = replyToolCalls(message['tool_calls']);
  return toolCalls === undefined ? undefined : { content: message['content'], toolCalls };
}

/** A client for one model on one Ollama server (spec 012 contracts/ollama-lib.md). */
export function createModelClient({ host, model, timeoutMs = 120_000 }: OllamaClientConfig): ModelClient {
  try {
    new URL(host);
  } catch {
    throw new ModelConfigError(`host must be a URL, got '${host}'`, 'host');
  }

  // A client span per call, a child of the caller's (spec 013 FR-017), named and attributed per the OpenTelemetry
  // generative AI semantic conventions; no prompt, tool argument or reply text, which may hold user data
  const span: SpanOptions = {
    kind: 'client',
    attributes: { 'gen_ai.operation.name': 'chat', 'gen_ai.provider.name': 'ollama', 'gen_ai.request.model': model },
  };

  return {
    chat: async ({ messages, tools, format, signal }: ChatRequest) => {
      // A turn's tool phase and its answer phase are separate requests (ADR 0041)
      if (format !== undefined && tools !== undefined) {throw new ModelConfigError('format and tools cannot be sent together', 'format');}
      // Ollama's non-streamed overload takes `stream: false`
      const request: OllamaChatRequest & { stream: false } = {
        model,
        messages: joinSystem(messages).map(messageOf),
        stream: false,
        think: false,
        options: { temperature: 0 },
        ...(tools ? { tools: tools.map(toolOf) } : {}),
        ...(format ? { format } : {}),
      };
      return inSpan(`chat ${model}`, span, async () => {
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
          reply = await ollama.chat(request);
        } catch (error) {
          if (stop.aborted) {throw new ModelTimeoutError(`no reply from ${model} within ${timeoutMs} ms or the request was cancelled`);}
          const status = responseStatus(error);
          if (status !== undefined) {throw new ModelResponseError(`${model} answered with HTTP ${status}`, status);}
          if (error instanceof TypeError) {throw new ModelUnavailableError(`cannot reach the model server at ${host}`);}
          throw error;
        }
        const response = replyOf(reply);
        if (response === undefined) {throw new ModelResponseError(`${model} answered without message.content or with malformed tool_calls`, 200);}
        return response;
      });
    },
  };
}
