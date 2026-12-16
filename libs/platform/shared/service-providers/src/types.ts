import type { Env } from 'runtime-agnostic-shared-config';
import type { SecretSource } from 'runtime-agnostic-shared-secret-contracts';
import type { LanguageModel } from './language-models/types.ts';

// Provider-neutral service provider, client, and LLM wire contracts (ADR 0076, ADR 0088, ADR 0107).

/**
 * Runtime options shared by every service provider when constructing its client.
 * Concrete providers extend this interface with their own provider-specific settings.
 */
export interface BaseClientOptions {
  /**
   * Secret source from which the client reads API keys or credentials by secret name (ADR 0089).
   * @example createEnvSecretSource(process.env)
   */
  readonly secrets: SecretSource;

  /**
   * Maximum time in milliseconds a single model request may run before timing out.
   * Defaults to `DEFAULT_TIMEOUT_IN_MS` (120_000) during client construction when omitted.
   * @example 120_000
   */
  readonly timeoutInMs?: number;
}

/**
 * Descriptor and JSON Schema signature for an invocation capability offered to the language model.
 * Serialized into each vendor SDK's tool/function schema format by the concrete provider client.
 */
export interface AgentInvocationType {
  /**
   * Plain-English description telling the language model when and how to invoke this capability.
   * @example 'Run a filtered query against a dataset'
   */
  readonly description: string;

  /**
   * Unique capability name echoed back in `AgentInvocationRequest.name`.
   * @example 'query_dataset'
   */
  readonly name: string;

  /**
   * JSON Schema describing the object arguments the language model must supply.
   * Kept mutable (`Record<string, unknown>`) for vendor SDK request compatibility.
   * @example { type: 'object', properties: { dataset: { type: 'string' } }, required: ['dataset'] }
   */
  readonly parameters: Record<string, unknown>;
}

/**
 * One concrete invocation request returned by the language model in `ClientResponse.toolCalls`.
 * Validated by the agent host against the capability's schema before execution.
 */
export interface AgentInvocationRequest {
  /**
   * Raw unvalidated arguments supplied by the language model (unpublished trust boundary).
   * @example { dataset: 'expenses', limit: 20 }
   */
  readonly arguments: unknown;

  /**
   * Provider-assigned or locally generated correlation ID echoed back on the tool result message.
   * @example 'tooluse_01abc'
   */
  readonly id: string;

  /**
   * Name of the `AgentInvocationType` the language model asked to invoke.
   * @example 'query_dataset'
   */
  readonly name: string;
}

interface ClientMessageBase {
  /**
   * Message text sent to or received from the language model.
   * @example 'Show my expenses for November.'
   */
  readonly content: string;
}

interface SystemOrUserMessage extends ClientMessageBase {
  /**
   * Message sender role for system instructions or user input.
   * @example 'user'
   */
  readonly role: 'system' | 'user';
}

interface AssistantMessage extends ClientMessageBase {
  /**
   * Assistant turn role.
   */
  readonly role: 'assistant';

  /**
   * Invocation requests emitted by the language model during this assistant turn, if any.
   * @example [{ id: 'tooluse_1', name: 'query_dataset', arguments: { dataset: 'expenses' } }]
   */
  readonly toolCalls?: readonly AgentInvocationRequest[];
}

interface ToolResultMessage extends ClientMessageBase {
  /**
   * Tool result role carrying output back to the language model.
   */
  readonly role: 'tool';

  /**
   * Correlation ID matching the `AgentInvocationRequest.id` this result answers.
   * @example 'tooluse_1'
   */
  readonly toolCallId: string;

  /**
   * Name of the invoked capability whose output is carried in `content`.
   * @example 'query_dataset'
   */
  readonly toolName: string;
}

/** One turn message in a `ClientRequest` conversation history. */
export type ClientMessage = SystemOrUserMessage | AssistantMessage | ToolResultMessage;

/**
 * One non-streamed inference request passed to `ServiceProviderClient.chat`.
 */
export interface ClientRequest {
  /**
   * Ordered conversation messages sent to the language model.
   * @example [{ role: 'user', content: 'List recent expenses' }]
   */
  readonly messages: readonly ClientMessage[];

  /**
   * JSON Schema constraining the language model's structured reply; never combined with `tools`.
   * @example { type: 'object', properties: { outcome: { type: 'string' } } }
   */
  readonly format?: Record<string, unknown>;

  /**
   * Abort signal cancelling the in-flight request when the turn deadline or caller aborts.
   * @example AbortSignal.timeout(30_000)
   */
  readonly signal?: AbortSignal;

  /**
   * Capabilities the language model may request to invoke; never combined with `format`.
   * @example [{ name: 'query_dataset', description: 'Query rows', parameters: { type: 'object' } }]
   */
  readonly tools?: readonly AgentInvocationType[];
}

/**
 * One non-streamed reply returned by `ServiceProviderClient.chat`.
 */
export interface ClientResponse {
  /**
   * Text content emitted by the language model (empty string when the reply contains only invocation requests).
   * @example '{"outcome":"answered","components":[]}'
   */
  readonly content: string;

  /**
   * Invocation requests emitted by the language model during this reply.
   * @example [{ id: 'tooluse_1', name: 'query_dataset', arguments: { dataset: 'expenses' } }]
   */
  readonly toolCalls: readonly AgentInvocationRequest[];
}

/**
 * Client bound to one concrete service provider and one target language model.
 */
export interface ServiceProviderClient {
  /**
   * Provider-agnostic language model traits used by this client.
   * @example CLAUDE_HAIKU_5_5
   */
  readonly languageModel: LanguageModel;

  /**
   * The provider's own wire model identifier sent to its API and stored in `chat.agent_steps.model`.
   * @example 'us.anthropic.claude-haiku-5-5'
   */
  readonly providerModelKey: string;

  /**
   * Sends one non-streamed inference request and returns the language model's text and invocation requests.
   * @example await provider.client.chat({ messages: [{ role: 'user', content: 'Hello' }] })
   */
  chat(request: ClientRequest): Promise<ClientResponse>;
}

/**
 * One configured service provider (Bedrock, Claude API, Ollama) exposing its lazily created client.
 */
export interface ServiceProvider {
  /**
   * Lazily constructed and cached client for this provider's selected language model.
   * @example provider.client.chat(request)
   */
  readonly client: ServiceProviderClient;

  /**
   * Programmatic identifier of this service provider (`AI_PROVIDER` key, stored in `chat.agent_steps.provider`).
   * @example 'bedrock'
   */
  readonly id: string;
}

/**
 * Construction options passed to `BaseServiceProvider` and its concrete subclasses.
 */
export interface BaseServiceProviderOptions<TClientOptions extends BaseClientOptions = BaseClientOptions> {
  /**
   * Provider-specific runtime client options passed into `createClient`.
   * @example { secrets, timeoutInMs: 120_000 }
   */
  readonly clientOptions: TClientOptions;

  /**
   * Programmatic identifier of this service provider (`AI_PROVIDER` key).
   * @example 'bedrock'
   */
  readonly id: string;

  /**
   * Provider-agnostic language model traits for the selected model.
   * @example CLAUDE_HAIKU_5_5
   */
  readonly languageModel: LanguageModel;

  /**
   * Provider-specific wire model identifier sent to the provider's API.
   * @example 'us.anthropic.claude-haiku-5-5'
   */
  readonly providerModelKey: string;
}

/**
 * Result of validating a service provider's settings and model selection before instantiation.
 */
export type ServiceProviderBuildResult =
  | { readonly build: (options: BaseClientOptions) => ServiceProvider }
  | { readonly errors: readonly string[] };

/**
 * Factory entry in `SERVICE_PROVIDER_FACTORIES` validating `AI_MODEL` and provider settings for one provider.
 */
export type ServiceProviderFactory = (env: Env) => ServiceProviderBuildResult;
