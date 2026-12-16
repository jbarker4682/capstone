import { readSetting, urlWith, type Env, type Setting } from 'runtime-agnostic-shared-config';
import { BaseServiceProvider } from '../../base-service-provider.ts';
import { readSupportedModel, type SupportedModelEntry } from '../../functions/read-supported-model.ts';
import { FAKE_MODEL } from '../../language-models/fake-model.ts';
import { QWEN_3_6 } from '../../language-models/qwen-3-6.ts';
import type { ServiceProviderBuildResult, ServiceProviderClient, ServiceProviderFactory } from '../../types.ts';
import { createOllamaClient } from './create-ollama-client.ts';
import type { OllamaClientOptions } from './types.ts';

const OLLAMA_PROVIDER_ID = 'ollama';

export const OLLAMA_HOST: Setting<string> = {
  name: 'OLLAMA_HOST',
  parse: (raw) => urlWith(raw, ['http:', 'https:']),
  expected: 'an http: or https: URL',
};

/**
 * Language models served by Ollama locally and in end-to-end tests.
 * `fake-model` targets `tools-test-e2e`'s fake Ollama server with no test double in the service.
 */
export const OLLAMA_SUPPORTED_MODELS: Readonly<Record<string, SupportedModelEntry>> = {
  'qwen3.6:27b': {
    languageModel: QWEN_3_6,
    providerModelKey: 'qwen3.6:27b',
  },
  'fake-model': {
    languageModel: FAKE_MODEL,
    providerModelKey: 'fake-model',
  },
};

/** Service provider backed by an Ollama HTTP server. */
export class OllamaServiceProvider extends BaseServiceProvider<OllamaClientOptions> {
  protected override createClient(options: OllamaClientOptions): ServiceProviderClient {
    return createOllamaClient({
      host: options.host,
      languageModel: this.languageModel,
      providerModelKey: this.providerModelKey,
      ...(options.timeoutInMs === undefined ? {} : { timeoutInMs: options.timeoutInMs }),
    });
  }
}

/** Validates `AI_MODEL` and `OLLAMA_HOST` and returns a builder for `OllamaServiceProvider`. */
export const createOllamaServiceProviderFactory: ServiceProviderFactory = (env: Env): ServiceProviderBuildResult => {
  const model = readSupportedModel(env, OLLAMA_PROVIDER_ID, OLLAMA_SUPPORTED_MODELS);
  const host = readSetting(env, OLLAMA_HOST);
  const errors = [
    ...('error' in model ? [model.error] : []),
    ...('error' in host ? [host.error] : []),
  ];
  if (errors.length > 0) {
    return { errors };
  }
  if ('error' in model || 'error' in host) {
    return { errors };
  }
  const { languageModel, providerModelKey } = model.entry;
  const resolvedHost = host.value;
  return {
    build: (baseOptions) =>
      new OllamaServiceProvider({
        id: OLLAMA_PROVIDER_ID,
        languageModel,
        providerModelKey,
        clientOptions: {
          ...baseOptions,
          host: resolvedHost,
        },
      }),
  };
};
