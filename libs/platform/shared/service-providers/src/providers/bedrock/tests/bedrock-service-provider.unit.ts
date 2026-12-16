import { createMemorySecretSource } from 'platform-shared-secrets';
import { AI_MODEL } from '../../../constants.ts';
import {
  BEDROCK_REGION,
  BEDROCK_SUPPORTED_MODELS,
  BedrockServiceProvider,
  createBedrockServiceProviderFactory,
} from '../bedrock-service-provider.ts';

describe('BedrockServiceProvider', () => {
  it('builds a provider and client for every supported Bedrock model', () => {
    const secrets = createMemorySecretSource({});
    for (const [modelName, expected] of Object.entries(BEDROCK_SUPPORTED_MODELS)) {
      const result = createBedrockServiceProviderFactory({
        [AI_MODEL]: modelName,
        [BEDROCK_REGION.name]: 'us-east-1',
      });
      if ('errors' in result) {
        throw new Error(result.errors.join('; '));
      }
      const provider = result.build({ secrets, timeoutInMs: 1000 });
      expect(provider).toBeInstanceOf(BedrockServiceProvider);
      expect(provider.id).toBe('bedrock');
      expect(provider.client.languageModel).toBe(expected.languageModel);
      expect(provider.client.providerModelKey).toBe(expected.providerModelKey);
      expect(typeof provider.client.chat).toBe('function');
    }
  });

  it('reports missing AWS_REGION and invalid AI_MODEL together', () => {
    const result = createBedrockServiceProviderFactory({ [AI_MODEL]: 'unknown-model' });
    expect('errors' in result).toBe(true);
    if ('errors' in result) {
      expect(result.errors).toHaveLength(2);
      expect(result.errors[0]).toContain(AI_MODEL);
      expect(result.errors[1]).toContain(BEDROCK_REGION.name);
    }
  });
});
