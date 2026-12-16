import { nonEmpty, readSetting, type Env, type Setting } from 'runtime-agnostic-shared-config';
import { BaseServiceProvider } from '../../base-service-provider.ts';
import { readSupportedModel, type SupportedModelEntry } from '../../functions/read-supported-model.ts';
import { CLAUDE_HAIKU_5_5 } from '../../language-models/claude-haiku-5-5.ts';
import type { ServiceProviderBuildResult, ServiceProviderClient, ServiceProviderFactory } from '../../types.ts';
import { createAnthropicClient } from './create-anthropic-client.ts';
import type { ClaudeApiClientOptions } from './types.ts';

const CLAUDE_API_PROVIDER_ID = 'claude-api';

/** Anthropic's Messages API URL, always passed so `ANTHROPIC_BASE_URL` in the environment never redirects the key. */
const CLAUDE_API_URL = 'https://api.anthropic.com';

// The name of the secret holding the API key, never the key (ADR 0089): locally `bws run` sets ANTHROPIC_API_KEY; on
// AWS the setting names the Secrets Manager secret
export const ANTHROPIC_API_KEY_SECRET: Setting<string> = {
  name: 'ANTHROPIC_API_KEY_SECRET',
  default: 'ANTHROPIC_API_KEY',
  parse: nonEmpty,
  expected: 'a secret name',
};

/** Language models served by the Claude Messages API, keyed by `AI_MODEL` selection value. */
export const CLAUDE_API_SUPPORTED_MODELS: Readonly<Record<string, SupportedModelEntry>> = {
  'claude-haiku-5-5': {
    languageModel: CLAUDE_HAIKU_5_5,
    providerModelKey: 'claude-haiku-5-5',
  },
};

/** Service provider backed by Anthropic's Claude Messages API. */
export class ClaudeApiServiceProvider extends BaseServiceProvider<ClaudeApiClientOptions> {
  protected override createClient(options: ClaudeApiClientOptions): ServiceProviderClient {
    return createAnthropicClient({
      languageModel: this.languageModel,
      providerModelKey: this.providerModelKey,
      baseURL: options.baseURL ?? CLAUDE_API_URL,
      // The SDK asks for the key before each request, so a rotated key is used without a restart
      apiKey: () => options.secrets.get(options.apiKeySecretName),
      ...(options.maxRetries === undefined ? {} : { maxRetries: options.maxRetries }),
      ...(options.maxTokens === undefined ? {} : { maxTokens: options.maxTokens }),
      ...(options.timeoutInMs === undefined ? {} : { timeoutInMs: options.timeoutInMs }),
    });
  }
}

/** Validates `AI_MODEL` and `ANTHROPIC_API_KEY_SECRET` and returns a builder for `ClaudeApiServiceProvider`. */
export const createClaudeApiServiceProviderFactory: ServiceProviderFactory = (env: Env): ServiceProviderBuildResult => {
  const model = readSupportedModel(env, CLAUDE_API_PROVIDER_ID, CLAUDE_API_SUPPORTED_MODELS);
  const keyName = readSetting(env, ANTHROPIC_API_KEY_SECRET);
  const errors = [
    ...('error' in model ? [model.error] : []),
    ...('error' in keyName ? [keyName.error] : []),
  ];
  if (errors.length > 0) {
    return { errors };
  }
  if ('error' in model || 'error' in keyName) {
    return { errors };
  }
  const { languageModel, providerModelKey } = model.entry;
  const apiKeySecretName = keyName.value;
  return {
    build: (baseOptions) =>
      new ClaudeApiServiceProvider({
        id: CLAUDE_API_PROVIDER_ID,
        languageModel,
        providerModelKey,
        clientOptions: {
          ...baseOptions,
          apiKeySecretName,
        },
      }),
  };
};
