import { Anthropic, APIConnectionError, APIError } from '@anthropic-ai/sdk';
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

export interface AnthropicClientConfig extends ModelClientConfig {
  /**
   * Returns the API key; the SDK calls it before each request (`ClientOptions.apiKey`), so the caller reads the key
   * through its secret source and no setting holds it (ADR 0089).
   */
  apiKey: () => Promise<string>;
  /**
   * The Messages API URL: the provider's `CLAUDE_API_URL`, or a local stand-in in tests. Required, because the SDK
   * takes `ANTHROPIC_BASE_URL` from the environment when none is passed, which would send the key elsewhere (#272).
   */
  baseURL: string;
  /** The reply's token limit (`max_tokens`, which the Messages API requires); default 4096, as the Bedrock adapter. */
  maxTokens?: number;
  /** The SDK's retries per call (429, 5xx, connection errors); its default (2) when left out. Tests of an unreachable server set 0. */
  maxRetries?: number;
  /**
   * Turns off Claude's thinking (a Claude field, so the caller decides). `ChatMessage` cannot carry a thinking block,
   * and Claude refuses a replayed tool turn whose thinking block is missing.
   */
  disableThinking?: boolean;
}

type Role = 'user' | 'assistant';
interface Turn {
  role: Role;
  content: Anthropic.ContentBlockParam[];
}

const DEFAULT_MAX_TOKENS = 4096;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// The Messages API takes an object schema for a tool's input (`Tool.InputSchema` declares `type: 'object'`)
function toolOf({ name, description, parameters }: ToolDefinition): Anthropic.Tool {
  if (parameters['type'] !== 'object') {throw new ModelConfigError(`tool ${name}'s parameters must be an object schema`, 'tools');}
  return { name, description, input_schema: { ...parameters, type: 'object' } };
}

function toolUseOf({ id, name, arguments: args }: ToolCall): Anthropic.ToolUseBlockParam {
  if (!isRecord(args)) {throw new ModelConfigError(`tool call ${name}'s arguments must be an object`, 'messages');}
  return { type: 'tool_use', id, name, input: args };
}

function contentOf(message: Exclude<ChatMessage, { role: 'system' }>): Anthropic.ContentBlockParam[] {
  switch (message.role) {
    case 'tool':
      return [{ type: 'tool_result', tool_use_id: message.toolCallId, content: message.content }];
    case 'assistant':
      // An empty text block is refused, and an assistant turn that only calls tools has no text
      return [...(message.content === '' ? [] : [{ type: 'text' as const, text: message.content }]), ...(message.toolCalls ?? []).map(toolUseOf)];
    case 'user':
      return [{ type: 'text', text: message.content }];
  }
}

// Tool results go back in a user message, and consecutive messages of one role are merged, as the Bedrock adapter does:
// runTurn sends several tool results, which then reach the model as one user turn
function conversationOf(messages: readonly ChatMessage[]): { system: Anthropic.TextBlockParam[]; messages: Turn[] } {
  const system: Anthropic.TextBlockParam[] = [];
  const merged: Turn[] = [];
  for (const message of messages) {
    if (message.role === 'system') {
      system.push({ type: 'text', text: message.content });
      continue;
    }
    const role: Role = message.role === 'assistant' ? 'assistant' : 'user';
    const content = contentOf(message);
    const last = merged.at(-1);
    if (last !== undefined && last.role === role) {last.content = [...last.content, ...content];}
    else {merged.push({ role, content });}
  }
  return { system, messages: merged };
}

function replyOf(message: Anthropic.Message): ChatResponse {
  const content = message.content.flatMap((block) => (block.type === 'text' ? [block.text] : [])).join('');
  // Claude's own id is kept: the tool result must echo it (tool_use_id)
  const toolCalls = message.content.flatMap((block): ToolCall[] => (block.type === 'tool_use' ? [{ id: block.id, name: block.name, arguments: block.input }] : []));
  return { content, toolCalls };
}

/** A client for one model on the Claude Messages API (#272, ADR 0088). */
export function createAnthropicModelClient(config: AnthropicClientConfig): ModelClient {
  const { model, timeoutMs = 120_000, maxTokens = DEFAULT_MAX_TOKENS } = config;
  if (model.trim() === '') {throw new ModelConfigError('model must not be blank', 'model');}
  try {
    new URL(config.baseURL);
  } catch {
    throw new ModelConfigError(`baseURL must be a URL, got '${config.baseURL}'`, 'baseURL');
  }
  // Every option is passed, so no ANTHROPIC_* variable in the environment chooses the key or the URL. The SDK's own
  // spans and trace headers are off: the span below is the one each adapter makes (ADR 0088 item 4)
  const client = new Anthropic({
    apiKey: config.apiKey,
    baseURL: config.baseURL,
    ...(config.maxRetries === undefined ? {} : { maxRetries: config.maxRetries }),
    openTelemetry: { traces: false, propagation: false },
  });

  // A client span per call, named and attributed per the OpenTelemetry generative AI conventions (gen_ai.provider.name
  // anthropic); no prompt, tool argument or reply text, which may hold user data
  const span: SpanOptions = {
    kind: 'client',
    attributes: { 'gen_ai.operation.name': 'chat', 'gen_ai.provider.name': 'anthropic', 'gen_ai.request.model': model },
  };

  return {
    chat: async ({ messages, tools, format, signal }: ChatRequest) => {
      // A turn's tool phase and its answer phase are separate requests (ADR 0041)
      if (format !== undefined && tools !== undefined) {throw new ModelConfigError('format and tools cannot be sent together', 'format');}
      const conversation = conversationOf(messages);
      // No temperature, top_p or top_k: API version 2026-10-21 refuses them on every model, and the SDK declares none
      const params: Anthropic.MessageCreateParamsNonStreaming = {
        model,
        max_tokens: maxTokens,
        messages: conversation.messages,
        ...(conversation.system.length === 0 ? {} : { system: conversation.system }),
        ...(tools === undefined ? {} : { tools: tools.map(toolOf) }),
        ...(format === undefined ? {} : { output_config: { format: { type: 'json_schema', schema: format } } }),
        ...(config.disableThinking === true ? { thinking: { type: 'disabled' } } : {}),
      };
      return inSpan(`chat ${model}`, span, async (handle) => {
        const limit = AbortSignal.timeout(timeoutMs);
        const stop = signal ? AbortSignal.any([signal, limit]) : limit;
        let reply: Anthropic.Message;
        try {
          // The signal bounds the whole call, the SDK's retries included
          reply = await client.messages.create(params, { signal: stop });
        } catch (error) {
          // The original error rides along as the cause, so a log keeps the root reason
          if (stop.aborted) {throw new ModelTimeoutError(`no reply from ${model} within ${timeoutMs} ms or the request was cancelled`, { cause: error });}
          // APIConnectionError is an APIError without a status, so it is checked first
          if (error instanceof APIConnectionError) {throw new ModelUnavailableError('cannot reach the Claude API', { cause: error });}
          if (error instanceof APIError && typeof error.status === 'number') {
            throw new ModelResponseError(`${model} answered with HTTP ${error.status}`, error.status);
          }
          throw error;
        }
        handle.setAttributes({
          'gen_ai.usage.input_tokens': reply.usage.input_tokens,
          'gen_ai.usage.output_tokens': reply.usage.output_tokens,
          ...(reply.stop_reason === null ? {} : { 'gen_ai.response.finish_reasons': [reply.stop_reason] }),
        });
        return replyOf(reply);
      });
    },
  };
}
