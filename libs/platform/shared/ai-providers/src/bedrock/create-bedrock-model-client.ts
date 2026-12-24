import {
  BedrockRuntimeClient,
  BedrockRuntimeServiceException,
  ConverseCommand,
  type ContentBlock,
  type ConverseCommandInput,
  type ConverseCommandOutput,
  type Message,
  type SystemContentBlock,
  type Tool,
  type ToolUseBlock,
} from '@aws-sdk/client-bedrock-runtime';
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

export interface BedrockClientConfig extends ModelClientConfig {
  /** The AWS Region to call; `AWS_REGION` (which Lambda sets) when left out. */
  region?: string;
  /** Another Bedrock runtime URL, e.g. a local stand-in in tests; the Region's endpoint when left out. */
  endpoint?: string;
  /** The reply's token limit; default 4096. Bedrock stops a longer reply with `max_tokens`. */
  maxTokens?: number;
  /** The SDK's attempts per call; its default when left out. Tests of an unreachable server set 1. */
  maxAttempts?: number;
  /**
   * Turns off Claude's adaptive thinking (a Claude field, so the caller decides). `ChatMessage` cannot carry a
   * thinking block, and Claude refuses a replayed turn whose thinking block is missing or changed.
   */
  disableThinking?: boolean;
}

/** A JSON value as the SDK declares it for tool schemas, tool arguments and extra model fields. */
type Document = Exclude<ToolUseBlock['input'], undefined>;

const DEFAULT_MAX_TOKENS = 4096;
// Bedrock's rule for a tool name (API reference, ToolSpecification)
const TOOL_NAME = /^[a-zA-Z0-9_-]{1,64}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// Our JSON values are `unknown` until checked; the SDK's document type admits only JSON, so each value is checked
// rather than cast
function documentOf(value: unknown, setting: string): Document {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') {return value;}
  if (typeof value === 'number' && Number.isFinite(value)) {return value;}
  if (Array.isArray(value)) {return value.map((item) => documentOf(item, setting));}
  if (isRecord(value)) {return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, documentOf(item, setting)]));}
  throw new ModelConfigError(`${setting} holds a value that is not JSON`, setting);
}

function toolOf({ name, description, parameters }: ToolDefinition): Tool {
  if (!TOOL_NAME.test(name)) {throw new ModelConfigError(`tool name '${name}' is outside Bedrock's [a-zA-Z0-9_-]{1,64}`, 'tools');}
  return { toolSpec: { name, description, inputSchema: { json: documentOf(parameters, 'tools') } } };
}

function toolUseOf({ id, name, arguments: args }: ToolCall): ContentBlock {
  if (!isRecord(args)) {throw new ModelConfigError(`tool call ${name}'s arguments must be an object`, 'messages');}
  return { toolUse: { toolUseId: id, name, input: documentOf(args, 'messages') } };
}

function contentOf(message: Exclude<ChatMessage, { role: 'system' }>): ContentBlock[] {
  switch (message.role) {
    case 'tool':
      return [{ toolResult: { toolUseId: message.toolCallId, content: [{ text: message.content }] } }];
    case 'assistant':
      return [...(message.content === '' ? [] : [{ text: message.content }]), ...(message.toolCalls ?? []).map(toolUseOf)];
    case 'user':
      return [{ text: message.content }];
  }
}

// Tool results go back in a user message (Converse guide, client-side tool use), and consecutive messages of one role
// are merged: runTurn sends several tool results, and two user messages in a row, which Converse examples never show
function conversationOf(messages: readonly ChatMessage[]): { system: SystemContentBlock[]; messages: Message[] } {
  const system: SystemContentBlock[] = [];
  const merged: Message[] = [];
  for (const message of messages) {
    if (message.role === 'system') {
      system.push({ text: message.content });
      continue;
    }
    const role = message.role === 'assistant' ? 'assistant' : 'user';
    const content = contentOf(message);
    const last = merged.at(-1);
    if (last !== undefined && last.role === role) {last.content = [...(last.content ?? []), ...content];}
    else {merged.push({ role, content });}
  }
  return { system, messages: merged };
}

function replyOf(output: ConverseCommandOutput, model: string): ChatResponse {
  const message = output.output?.message;
  if (message === undefined) {throw new ModelResponseError(`${model} answered without output.message`, 200);}
  const blocks = message.content ?? [];
  const content = blocks.flatMap((block) => (block.text === undefined ? [] : [block.text])).join('');
  // Bedrock's own id is kept: the tool result must echo it (client-side tool use)
  const toolCalls = blocks.flatMap((block): ToolCall[] => {
    const use = block.toolUse;
    if (use?.toolUseId === undefined || use.name === undefined) {return [];}
    return [{ id: use.toolUseId, name: use.name, arguments: use.input }];
  });
  return { content, toolCalls };
}

// A socket-level failure (refused, DNS, reset) carries a system error code such as ECONNREFUSED
function isNetworkError(error: unknown): boolean {
  return error instanceof Error && 'code' in error && typeof error.code === 'string' && error.code.startsWith('E');
}

/** A client for one model on Amazon Bedrock's Converse API (spec 012 T029, contracts/ollama-lib.md). */
export function createBedrockModelClient(config: BedrockClientConfig): ModelClient {
  const { model, timeoutMs = 120_000, maxTokens = DEFAULT_MAX_TOKENS } = config;
  if (model.trim() === '') {throw new ModelConfigError('model must not be blank', 'model');}
  const region = config.region ?? process.env['AWS_REGION'];
  if (region === undefined || region === '') {throw new ModelConfigError('region is not set and AWS_REGION is empty', 'region');}
  if (config.endpoint !== undefined) {
    try {
      new URL(config.endpoint);
    } catch {
      throw new ModelConfigError(`endpoint must be a URL, got '${config.endpoint}'`, 'endpoint');
    }
  }
  const client = new BedrockRuntimeClient({
    region,
    ...(config.endpoint === undefined ? {} : { endpoint: config.endpoint }),
    ...(config.maxAttempts === undefined ? {} : { maxAttempts: config.maxAttempts }),
  });

  // A client span per call, named and attributed per the OpenTelemetry generative AI conventions for AWS Bedrock
  // (gen_ai.provider.name MUST be aws.bedrock); no prompt, tool argument or reply text, which may hold user data
  const span: SpanOptions = {
    kind: 'client',
    attributes: { 'gen_ai.operation.name': 'chat', 'gen_ai.provider.name': 'aws.bedrock', 'gen_ai.request.model': model },
  };

  return {
    chat: async ({ messages, tools, format, signal }: ChatRequest) => {
      // A turn's tool phase and its answer phase are separate requests (ADR 0041)
      if (format !== undefined && tools !== undefined) {throw new ModelConfigError('format and tools cannot be sent together', 'format');}
      const conversation = conversationOf(messages);
      const input: ConverseCommandInput = {
        modelId: model,
        messages: conversation.messages,
        ...(conversation.system.length === 0 ? {} : { system: conversation.system }),
        inferenceConfig: { maxTokens, temperature: 0 },
        ...(tools === undefined ? {} : { toolConfig: { tools: tools.map(toolOf) } }),
        // The schema field is a JSON string (API reference, JsonSchemaDefinition)
        ...(format === undefined
          ? {}
          : { outputConfig: { textFormat: { type: 'json_schema', structure: { jsonSchema: { schema: JSON.stringify(format) } } } } }),
        ...(config.disableThinking === true ? { additionalModelRequestFields: { thinking: { type: 'disabled' } } } : {}),
      };
      return inSpan(`chat ${model}`, span, async (handle) => {
        const limit = AbortSignal.timeout(timeoutMs);
        const stop = signal ? AbortSignal.any([signal, limit]) : limit;
        let output: ConverseCommandOutput;
        try {
          output = await client.send(new ConverseCommand(input), { abortSignal: stop });
        } catch (error) {
          // The original error rides along as the cause, so a log keeps the root reason
          if (stop.aborted) {throw new ModelTimeoutError(`no reply from ${model} within ${timeoutMs} ms or the request was cancelled`, { cause: error });}
          if (error instanceof BedrockRuntimeServiceException) {
            const status = error.$metadata.httpStatusCode ?? 0;
            throw new ModelResponseError(`${model} answered with ${error.name} (HTTP ${status})`, status);
          }
          if (isNetworkError(error)) {throw new ModelUnavailableError(`cannot reach Bedrock in ${region}`, { cause: error });}
          throw error;
        }
        handle.setAttributes({
          ...(output.usage?.inputTokens === undefined ? {} : { 'gen_ai.usage.input_tokens': output.usage.inputTokens }),
          ...(output.usage?.outputTokens === undefined ? {} : { 'gen_ai.usage.output_tokens': output.usage.outputTokens }),
          ...(output.stopReason === undefined ? {} : { 'gen_ai.response.finish_reasons': [output.stopReason] }),
        });
        return replyOf(output, model);
      });
    },
  };
}
