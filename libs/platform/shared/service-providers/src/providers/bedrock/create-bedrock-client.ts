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
import type { BedrockClientConfig } from './types.ts';

/** A JSON value as the SDK declares it for tool schemas, tool arguments, and extra model fields. */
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
  if (value === null || typeof value === 'string' || typeof value === 'boolean') {
    return value;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => documentOf(item, setting));
  }
  if (isRecord(value)) {
    const entries = Object.entries(value).map(([key, item]): [string, Document] => [key, documentOf(item, setting)]);
    return Object.fromEntries(entries);
  }
  throw new ServiceProviderConfigError(`${setting} holds a value that is not JSON`, setting);
}

function toolOf({ name, description, parameters }: AgentInvocationType): Tool {
  if (!TOOL_NAME.test(name)) {
    throw new ServiceProviderConfigError(`tool name '${name}' is outside Bedrock's [a-zA-Z0-9_-]{1,64}`, 'tools');
  }
  return {
    toolSpec: {
      name,
      description,
      inputSchema: { json: documentOf(parameters, 'tools') },
    },
  };
}

function toolUseOf({ id, name, arguments: args }: AgentInvocationRequest): ContentBlock {
  if (!isRecord(args)) {
    throw new ServiceProviderConfigError(`tool call ${name}'s arguments must be an object`, 'messages');
  }
  return {
    toolUse: {
      toolUseId: id,
      name,
      input: documentOf(args, 'messages'),
    },
  };
}

function contentOf(message: Exclude<ClientMessage, { readonly role: 'system' }>): ContentBlock[] {
  switch (message.role) {
    case 'tool': {
      return [
        {
          toolResult: {
            toolUseId: message.toolCallId,
            content: [{ text: message.content }],
          },
        },
      ];
    }
    case 'assistant': {
      const textBlocks = message.content === '' ? [] : [{ text: message.content }];
      const toolBlocks = (message.toolCalls ?? []).map(toolUseOf);
      return [...textBlocks, ...toolBlocks];
    }
    default: {
      return [{ text: message.content }];
    }
  }
}

// Tool results go back in a user message (Converse guide, client-side tool use), and consecutive messages of one role
// are merged: runTurn sends several tool results, and two user messages in a row, which Converse examples never show
function conversationOf(messages: readonly ClientMessage[]): {
  readonly system: SystemContentBlock[];
  readonly messages: Message[];
} {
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
    if (last !== undefined && last.role === role) {
      last.content = [...(last.content ?? []), ...content];
    } else {
      merged.push({ role, content });
    }
  }
  return { system, messages: merged };
}

function replyOf(output: ConverseCommandOutput, providerModelKey: string): ClientResponse {
  const message = output.output?.message;
  if (message === undefined) {
    throw new ServiceProviderResponseError(`${providerModelKey} answered without output.message`, 200);
  }
  const blocks = message.content ?? [];
  const content = blocks.flatMap((block) => (block.text === undefined ? [] : [block.text])).join('');
  // Bedrock's own id is kept: the tool result must echo it (client-side tool use)
  const toolCalls = blocks.flatMap((block): AgentInvocationRequest[] => {
    const use = block.toolUse;
    if (use?.toolUseId === undefined || use.name === undefined) {
      return [];
    }
    return [
      {
        id: use.toolUseId,
        name: use.name,
        arguments: use.input,
      },
    ];
  });
  return { content, toolCalls };
}

// A socket-level failure (refused, DNS, reset) carries a system error code such as ECONNREFUSED
function isNetworkError(error: unknown): boolean {
  return (
    error instanceof Error &&
    'code' in error &&
    typeof error.code === 'string' &&
    error.code.startsWith('E')
  );
}

/** Creates a client for one language model on Amazon Bedrock's Converse API (ADR 0076, ADR 0107). */
export function createBedrockClient(config: BedrockClientConfig): ServiceProviderClient {
  const {
    languageModel,
    providerModelKey,
    timeoutInMs = DEFAULT_TIMEOUT_IN_MS,
    maxTokens = DEFAULT_MAX_TOKENS,
  } = config;
  if (providerModelKey.trim() === '') {
    throw new ServiceProviderConfigError('providerModelKey must not be blank', 'providerModelKey');
  }
  const region = config.region ?? process.env['AWS_REGION'];
  if (region === undefined || region === '') {
    throw new ServiceProviderConfigError('region is not set and AWS_REGION is empty', 'region');
  }
  if (config.endpoint !== undefined) {
    try {
      new URL(config.endpoint);
    } catch {
      throw new ServiceProviderConfigError(`endpoint must be a URL, got '${config.endpoint}'`, 'endpoint');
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
    attributes: {
      'gen_ai.operation.name': 'chat',
      'gen_ai.provider.name': 'aws.bedrock',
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
          : {
              outputConfig: {
                textFormat: {
                  type: 'json_schema' as const,
                  structure: { jsonSchema: { schema: JSON.stringify(format) } },
                },
              },
            };
      const thinkingFields = languageModel.isThinkingDisabled
        ? { additionalModelRequestFields: { thinking: { type: 'disabled' } } }
        : {};
      const input: ConverseCommandInput = {
        modelId: providerModelKey,
        messages: conversation.messages,
        ...(conversation.system.length === 0 ? {} : { system: conversation.system }),
        inferenceConfig: { maxTokens, temperature: 0 },
        ...(tools === undefined ? {} : { toolConfig: { tools: tools.map(toolOf) } }),
        ...outputConfig,
        ...thinkingFields,
      };
      return inSpan(`chat ${providerModelKey}`, span, async (handle) => {
        const limit = AbortSignal.timeout(timeoutInMs);
        const stop = signal ? AbortSignal.any([signal, limit]) : limit;
        let output: ConverseCommandOutput;
        try {
          output = await client.send(new ConverseCommand(input), { abortSignal: stop });
        } catch (error) {
          // The original error rides along as the cause, so a log keeps the root reason
          if (stop.aborted) {
            throw new ServiceProviderTimeoutError(
              `no reply from ${providerModelKey} within ${timeoutInMs} ms or the request was cancelled`,
              { cause: error },
            );
          }
          if (error instanceof BedrockRuntimeServiceException) {
            const status = error.$metadata.httpStatusCode ?? 0;
            throw new ServiceProviderResponseError(
              `${providerModelKey} answered with ${error.name} (HTTP ${status})`,
              status,
            );
          }
          if (isNetworkError(error)) {
            throw new ServiceProviderUnavailableError(`cannot reach Bedrock in ${region}`, { cause: error });
          }
          throw error;
        }
        handle.setAttributes({
          ...(output.usage?.inputTokens === undefined
            ? {}
            : { 'gen_ai.usage.input_tokens': output.usage.inputTokens }),
          ...(output.usage?.outputTokens === undefined
            ? {}
            : { 'gen_ai.usage.output_tokens': output.usage.outputTokens }),
          ...(output.stopReason === undefined
            ? {}
            : { 'gen_ai.response.finish_reasons': [output.stopReason] }),
        });
        return replyOf(output, providerModelKey);
      });
    },
  };
}
