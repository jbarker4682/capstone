import { createBedrockServiceProviderFactory } from './providers/bedrock/bedrock-service-provider.ts';
import { createClaudeApiServiceProviderFactory } from './providers/claude-api/claude-api-service-provider.ts';
import { createOllamaServiceProviderFactory } from './providers/ollama/ollama-service-provider.ts';
import type { ServiceProviderFactory } from './types.ts';

/**
 * Available service provider factories keyed by `AI_PROVIDER` value (ADR 0088, ADR 0107).
 * Each factory validates `AI_MODEL` and its own settings before constructing a single concrete `ServiceProvider`.
 */
export const SERVICE_PROVIDER_FACTORIES = {
  ollama: createOllamaServiceProviderFactory,
  bedrock: createBedrockServiceProviderFactory,
  'claude-api': createClaudeApiServiceProviderFactory,
} as const satisfies Record<string, ServiceProviderFactory>;

export { BaseServiceProvider } from './base-service-provider.ts';
export { AI_MODEL, AI_PROVIDER } from './constants.ts';
export { ServiceProviderConfigError } from './errors/service-provider-config-error.ts';
export { ServiceProviderResponseError } from './errors/service-provider-response-error.ts';
export { ServiceProviderTimeoutError } from './errors/service-provider-timeout-error.ts';
export { ServiceProviderUnavailableError } from './errors/service-provider-unavailable-error.ts';
export { FAKE_MODEL } from './language-models/fake-model.ts';
export { ServiceProviderRegistry } from './service-provider-registry.ts';
export type {
  AgentInvocationRequest,
  AgentInvocationType,
  BaseClientOptions,
  ClientMessage,
  ClientRequest,
  ClientResponse,
  ServiceProvider,
  ServiceProviderClient,
  ServiceProviderFactory,
} from './types.ts';
