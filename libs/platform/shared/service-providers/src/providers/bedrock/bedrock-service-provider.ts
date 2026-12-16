import { nonEmpty, readSetting, type Env, type Setting } from 'runtime-agnostic-shared-config';
import { BaseServiceProvider } from '../../base-service-provider.ts';
import { readSupportedModel, type SupportedModelEntry } from '../../functions/read-supported-model.ts';
import { CLAUDE_HAIKU_5_5 } from '../../language-models/claude-haiku-5-5.ts';
import type { ServiceProviderBuildResult, ServiceProviderClient, ServiceProviderFactory } from '../../types.ts';
import { createBedrockClient } from './create-bedrock-client.ts';
import type { BedrockClientOptions } from './types.ts';

const BEDROCK_PROVIDER_ID = 'bedrock';

// Lambda sets AWS_REGION; reading it here makes a missing Region a start-up error rather than a failure at first call
export const BEDROCK_REGION: Setting<string> = {
  name: 'AWS_REGION',
  parse: nonEmpty,
  expected: 'an AWS Region, e.g. us-east-1',
};

/** Language models served by Amazon Bedrock, keyed by `AI_MODEL` selection value. */
export const BEDROCK_SUPPORTED_MODELS: Readonly<Record<string, SupportedModelEntry>> = {
  'claude-haiku-5-5': {
    languageModel: CLAUDE_HAIKU_5_5,
    providerModelKey: 'us.anthropic.claude-haiku-5-5',
  },
};

/** Service provider backed by Amazon Bedrock's Converse API. */
export class BedrockServiceProvider extends BaseServiceProvider<BedrockClientOptions> {
  protected override createClient(options: BedrockClientOptions): ServiceProviderClient {
    return createBedrockClient({
      languageModel: this.languageModel,
      providerModelKey: this.providerModelKey,
      region: options.region,
      ...(options.endpoint === undefined ? {} : { endpoint: options.endpoint }),
      ...(options.maxAttempts === undefined ? {} : { maxAttempts: options.maxAttempts }),
      ...(options.maxTokens === undefined ? {} : { maxTokens: options.maxTokens }),
      ...(options.timeoutInMs === undefined ? {} : { timeoutInMs: options.timeoutInMs }),
    });
  }
}

/** Validates `AI_MODEL` and `AWS_REGION` and returns a builder for `BedrockServiceProvider`. */
export const createBedrockServiceProviderFactory: ServiceProviderFactory = (env: Env): ServiceProviderBuildResult => {
  const model = readSupportedModel(env, BEDROCK_PROVIDER_ID, BEDROCK_SUPPORTED_MODELS);
  const region = readSetting(env, BEDROCK_REGION);
  const errors = [
    ...('error' in model ? [model.error] : []),
    ...('error' in region ? [region.error] : []),
  ];
  if (errors.length > 0) {
    return { errors };
  }
  if ('error' in model || 'error' in region) {
    return { errors };
  }
  const { languageModel, providerModelKey } = model.entry;
  const resolvedRegion = region.value;
  return {
    build: (baseOptions) =>
      new BedrockServiceProvider({
        id: BEDROCK_PROVIDER_ID,
        languageModel,
        providerModelKey,
        clientOptions: {
          ...baseOptions,
          region: resolvedRegion,
        },
      }),
  };
};
