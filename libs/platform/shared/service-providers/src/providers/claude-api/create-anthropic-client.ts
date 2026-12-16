import { Anthropic, APIConnectionError, APIError } from '@anthropic-ai/sdk';
import { inSpan, type SpanOptions } from 'platform-shared-tracing';
import { DEFAULT_TIMEOUT_IN_MS } from '../../constants.ts';
import { ServiceProviderConfigError } from '../../errors/service-provider-config-error.ts';
import { ServiceProviderResponseError } from '../../errors/service-provider-response-error.ts';
import { ServiceProviderTimeoutError } from '../../errors/service-provider-timeout-error.ts';
import { ServiceProviderUnavailableError } from '../../errors/service-provider-unavailable-error.ts';
import type {
  AgentInvocationRequest,
  AgentInvocationType,
  ClientMessage,
  ClientRequest,
  ClientResponse,
  ServiceProviderClient,
} from '../../types.ts';
import type { AnthropicClientConfig } from './types.ts';

type Role = 'user' | 'assistant';

interface Turn {
  content: Anthropic.ContentBlockParam[];
  role: Role;
}

const DEFAULT_MAX_TOKENS = 4096;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// The Messages API takes an object schema for a tool's input (`Tool.InputSchema` declares `type: 'object'`)
function toolOf({ name, description, parameters }: AgentInvocationType): Anthropic.Tool {
  if (parameters['type'] !== 'object') {
    throw new ServiceProviderConfigError(`tool ${name}'s parameters must be an object schema`, 'tools');
  }
  return {
    name,
    description,
    input_schema: { ...parameters, type: 'object' },
  };
}

function toolUseOf({ id, name, arguments: args }: AgentInvocationRequest): Anthropic.ToolUseBlockParam {
  if (!isRecord(args)) {
    throw new ServiceProviderConfigError(`tool call ${name}'s arguments must be an object`, 'messages');
  }
  return {
    type: 'tool_use',
    id,
    name,
    input: args,
  };
}

function contentOf(message: Exclude<ClientMessage, { readonly role: 'system' }>): Anthropic.ContentBlockParam[] {
  switch (message.role) {
    case 'tool': {
      return [
        {
          type: 'tool_result',
          tool_use_id: message.toolCallId,
          content: message.content,
        },
      ];
    }
    case 'assistant': {
      // An empty text block is refused, and an assistant turn that only calls tools has no text
      const textBlocks = message.content === '' ? [] : [{ type: 'text' as const, text: message.content }];
      const toolBlocks = (message.toolCalls ?? []).map(toolUseOf);
      return [...textBlocks, ...toolBlocks];
    }
    default: {
      return [{ type: 'text', text: message.content }];
    }
  }
}

// Tool results go back in a user message, and consecutive messages of one role are merged, as the Bedrock adapter does:
// runTurn sends several tool results, which then reach the model as one user turn
function conversationOf(messages: readonly ClientMessage[]): {
  readonly system: Anthropic.TextBlockParam[];
  readonly messages: Turn[];
} {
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
    if (last !== undefined && last.role === role) {
      last.content = [...last.content, ...content];
    } else {
      merged.push({ role, content });
    }
  }
  return { system, messages: merged };
}

function replyOf(message: Anthropic.Message): ClientResponse {
  const content = message.content.flatMap((block) => (block.type === 'text' ? [block.text] : [])).join('');
  // Claude's own id is kept: the tool result must echo it (tool_use_id)
  const toolCalls = message.content.flatMap((block): AgentInvocationRequest[] =>
    block.type === 'tool_use'
      ? [{ id: block.id, name: block.name, arguments: block.input }]
      : [],
  );
  return { content, toolCalls };
}

/** Creates a client for one language model on the Claude Messages API (#272, ADR 0088, ADR 0107). */
export function createAnthropicClient(config: AnthropicClientConfig): ServiceProviderClient {
  const {
    languageModel,
    providerModelKey,
    timeoutInMs = DEFAULT_TIMEOUT_IN_MS,
    maxTokens = DEFAULT_MAX_TOKENS,
  } = config;
  if (providerModelKey.trim() === '') {
    throw new ServiceProviderConfigError('providerModelKey must not be blank', 'providerModelKey');
  }
  try {
    new URL(config.baseURL);
  } catch {
    throw new ServiceProviderConfigError(`baseURL must be a URL, got '${config.baseURL}'`, 'baseURL');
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
    attributes: {
      'gen_ai.operation.name': 'chat',
      'gen_ai.provider.name': 'anthropic',
      'gen_ai.request.model': providerModelKey,
    },
  };

  return {
    languageModel,
    providerModelKey,
    chat: async ({ messages, tools, format, signal }: ClientRequest) => {
      // A turn's tool phase and its answer phase are separate requests (ADR 0041)
      if (format !== undefined && tools !== undefined) {
        throw new ServiceProviderConfigError('format and tools cannot be sent together', 'format');
      }
      const conversation = conversationOf(messages);
      const outputConfig =
        format === undefined
          ? {}
          : { output_config: { format: { type: 'json_schema' as const, schema: format } } };
      const thinkingConfig = languageModel.isThinkingDisabled ? { thinking: { type: 'disabled' as const } } : {};
      // No temperature, top_p or top_k: API version 2026-10-21 refuses them on every model, and the SDK declares none
      const params: Anthropic.MessageCreateParamsNonStreaming = {
        model: providerModelKey,
        max_tokens: maxTokens,
        messages: conversation.messages,
        ...(conversation.system.length === 0 ? {} : { system: conversation.system }),
        ...(tools === undefined ? {} : { tools: tools.map(toolOf) }),
        ...outputConfig,
        ...thinkingConfig,
      };
      return inSpan(`chat ${providerModelKey}`, span, async (handle) => {
        const limit = AbortSignal.timeout(timeoutInMs);
        const stop = signal ? AbortSignal.any([signal, limit]) : limit;
        let reply: Anthropic.Message;
        try {
          // The signal bounds the whole call, the SDK's retries included
          reply = await client.messages.create(params, { signal: stop });
        } catch (error) {
          // The original error rides along as the cause, so a log keeps the root reason
          if (stop.aborted) {
            throw new ServiceProviderTimeoutError(
              `no reply from ${providerModelKey} within ${timeoutInMs} ms or the request was cancelled`,
              { cause: error },
            );
          }
          // APIConnectionError is an APIError without a status, so it is checked first
          if (error instanceof APIConnectionError) {
            throw new ServiceProviderUnavailableError('cannot reach the Claude API', { cause: error });
          }
          if (error instanceof APIError && typeof error.status === 'number') {
            throw new ServiceProviderResponseError(
              `${providerModelKey} answered with HTTP ${error.status}`,
              error.status,
            );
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
