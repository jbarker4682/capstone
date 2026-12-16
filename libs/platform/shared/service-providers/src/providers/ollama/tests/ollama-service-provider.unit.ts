import { createMemorySecretSource } from 'platform-shared-secrets';
import { AI_MODEL } from '../../../constants.ts';
import {
  OLLAMA_HOST,
  OLLAMA_SUPPORTED_MODELS,
  OllamaServiceProvider,
  createOllamaServiceProviderFactory,
} from '../ollama-service-provider.ts';

describe('OllamaServiceProvider', () => {
  it('builds a provider and client for every supported Ollama model', () => {
    const secrets = createMemorySecretSource({});
    for (const [modelName, expected] of Object.entries(OLLAMA_SUPPORTED_MODELS)) {
      const result = createOllamaServiceProviderFactory({
        [AI_MODEL]: modelName,
        [OLLAMA_HOST.name]: 'http://127.0.0.1:11434',
      });
      if ('errors' in result) {
        throw new Error(result.errors.join('; '));
      }
      const provider = result.build({ secrets, timeoutInMs: 1000 });
      expect(provider).toBeInstanceOf(OllamaServiceProvider);
      expect(provider.id).toBe('ollama');
      expect(provider.client.languageModel).toBe(expected.languageModel);
      expect(provider.client.providerModelKey).toBe(expected.providerModelKey);
      expect(typeof provider.client.chat).toBe('function');
    }
  });

  it('refuses to start without OLLAMA_HOST, naming it', () => {
    const [modelName] = Object.keys(OLLAMA_SUPPORTED_MODELS);
    if (modelName === undefined) {
      throw new Error('ollama lists no model');
    }
    expect(createOllamaServiceProviderFactory({ [AI_MODEL]: modelName })).toEqual({
      errors: [`${OLLAMA_HOST.name} is required (${OLLAMA_HOST.expected})`],
    });
  });
});
